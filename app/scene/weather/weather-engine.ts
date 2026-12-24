/**
 * Weather overlay engine (Canvas2D, no dependencies). Mounted by
 * hero-weather-overlay.tsx only when the resolved weather is cloudy / rain /
 * storm; `clear` never imports this file or fetches /weather/*.
 *
 * Layers, bottom to top, all clipped to the baked glass mask and cut out
 * wherever Ari moves (weather-occluder.ts):
 *   window canvas (372x404, the glass box of the 1440x900 composition)
 *     painted overcast sky: two baked cloud tiles, tinted per phase, drifting
 *     at two speeds / the un-mixed foliage of the phase's clean plate, graded
 *     overcast (and softened in rain) / rain: wet-glass haze + sheen, three
 *     depths of angled streaks, baked bead sprites (rim, caustic, lamp
 *     specular) with slow sparkle, wavering rivulets with trails
 *   grade canvas (720x450, multiply): the room's overcast light, the baked
 *     sun-patch map dimmed and cooled, Ari cut out of it so skin keeps its colour.
 * Motion is an exact periodic function of time (weather-motion.ts); frames
 * advance at 12 fps like the painted clips. Reduced motion / Save-Data / a
 * frozen scene: one still frame (or the held frame), no rAF loop.
 */
import type { TimeOfDay } from "~/scene/vocab";

import {
  AMBIENT,
  foliageGrade,
  hasSunMap,
  LAMP,
  LAMP_COLOR,
  roomGrade,
  skyPalette,
  WX_BASE,
  WX_COMP,
  WX_CROP,
  WX_FPS,
  WX_ROI,
  WX_STATIC_T,
  WX_SUN_CROP,
  type RGB,
  type WeatherKind,
} from "./weather";
import {
  beadSparkle,
  buildRainLayout,
  cloudShift,
  DEPTHS,
  lightning,
  rivuletFade,
  rivuletPos,
  streakPos,
  type Depth,
  type RainLayout,
} from "./weather-motion";
import { createOccluder, type Occluder } from "./weather-occluder";

export type WeatherMode = "live" | "paused" | "static";

export interface WeatherEngineOptions {
  glass: HTMLCanvasElement;
  grade: HTMLCanvasElement;
  /** The element the hero layers live in (.scene_frame): the clips and the still are read from it. */
  frame: HTMLElement | null;
  phase: TimeOfDay;
  kind: WeatherKind;
  storm?: boolean;
  mode: WeatherMode;
  loadImage?: (url: string) => Promise<HTMLImageElement>;
  /** Called after the first frame is drawn. */
  onReady?: () => void;
}
export interface WeatherEngine {
  setMode(mode: WeatherMode): void;
  /** Draws the window layer at time t (s) without the loop; used by tests and the static frame. */
  renderAt(t: number): void;
  destroy(): void;
}

const TILE_W = 248;
const TILE_H = 202;
const TILE_DRAW_W = TILE_W * 2;
const SPR_CELL = { w: 24, h: 32, n: 10 };
/**
 * Room-distance scale of the glass drops. The baked bead / rivulet-head
 * sprites are painted at close-up size (up to ~18x20 px beads, ~8x26 px
 * heads on the 372x404 glass), which read as giant marbles from across the
 * room. They are drawn at this fraction of the atlas cell, centred on the
 * same point, so beads become small delicate glints (largest ~6x7 px).
 */
const DROP_SCALE = 0.34;
const DROP_W = SPR_CELL.w * DROP_SCALE;
const DROP_H = SPR_CELL.h * DROP_SCALE;
/** Rivulets: hair-thin trails and a proportionally smaller sway. */
const RIVULET_EDGE_W = 2.6 * DROP_SCALE * 1.3;
const RIVULET_CORE_W = 1.3 * DROP_SCALE * 1.3;
const RIVULET_AMP_SCALE = DROP_SCALE;
const GRADE_W = WX_COMP.w / 2;
const GRADE_H = WX_COMP.h / 2;

export const weatherAssetUrls = (phase: TimeOfDay, kind: WeatherKind) => {
  const urls = {
    mask: WX_BASE + "/mask.webp",
    ari: WX_BASE + "/ari.webp",
    back: WX_BASE + "/cloud-back.webp",
    front: WX_BASE + "/cloud-front.webp",
    foliage: WX_BASE + "/foliage-" + phase + ".webp",
  } as Record<string, string>;
  if (kind === "rain") urls.drops = WX_BASE + "/drops.webp";
  if (hasSunMap(phase)) urls.sun = WX_BASE + "/sun-" + phase + ".webp";
  return urls;
};

const defaultLoad = (url: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("weather asset failed: " + url));
    img.src = url;
  });

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};
const rgba = (c: RGB, a = 1) =>
  "rgba(" +
  Math.round(c[0]) +
  "," +
  Math.round(c[1]) +
  "," +
  Math.round(c[2]) +
  "," +
  a +
  ")";

/** Tone tile (gray RGB, alpha) -> colour tile through the 3-stop ramp D / M / L. */
function colorize(img: CanvasImageSource, pal: [RGB, RGB, RGB]) {
  const c = canvas(TILE_W, TILE_H);
  const x = c.getContext("2d", { willReadFrequently: true });
  if (!x) return c;
  x.drawImage(img, 0, 0, TILE_W, TILE_H);
  const d = x.getImageData(0, 0, TILE_W, TILE_H);
  const p = d.data;
  const [L, M, D] = pal;
  for (let i = 0; i < p.length; i += 4) {
    const t = p[i] / 255;
    const lo = Math.min(t * 2, 1);
    const hi = Math.max(0, Math.min(t * 2 - 1, 1));
    for (let k = 0; k < 3; k++) {
      const v = t < 0.5 ? D[k] + (M[k] - D[k]) * lo : M[k] + (L[k] - M[k]) * hi;
      p[i + k] = v;
    }
  }
  x.putImageData(d, 0, 0);
  return c;
}

export function createWeatherEngine(opts: WeatherEngineOptions): WeatherEngine {
  const { glass, grade, frame, phase, kind } = opts;
  const storm = !!opts.storm;
  const load = opts.loadImage ?? defaultLoad;
  const gctx = glass.getContext("2d");
  const rctx = grade.getContext("2d");
  let destroyed = false;
  let mode = opts.mode;
  let raf = 0;
  let t = WX_STATIC_T;
  let lastTs = 0;
  let lastStep = -1;
  let built: Built | null = null;
  let occ: Occluder | null = null;

  interface Built {
    maskC: HTMLCanvasElement;
    back: HTMLCanvasElement;
    front: HTMLCanvasElement;
    frontAlpha: number;
    foliage: HTMLCanvasElement;
    haze: HTMLCanvasElement | null;
    gradeBase: HTMLCanvasElement;
    ariC: HTMLCanvasElement;
    layout: RainLayout | null;
    streakSpr: Record<Depth, HTMLCanvasElement> | null;
    bodyAtlas: HTMLImageElement | null;
    hiAtlas: HTMLCanvasElement | null;
  }

  const build = (img: Record<string, HTMLImageElement>): Built => {
    const pal = skyPalette(phase, kind, storm);
    const amb = AMBIENT[phase];
    const back = colorize(img.back, pal);
    const front = colorize(img.front, pal);
    // mask: R channel -> alpha
    const maskC = canvas(WX_ROI.w, WX_ROI.h);
    {
      const x = maskC.getContext("2d", { willReadFrequently: true });
      if (x) {
        x.drawImage(img.mask, 0, 0);
        const d = x.getImageData(0, 0, WX_ROI.w, WX_ROI.h);
        for (let i = 0; i < d.data.length; i += 4) {
          d.data[i + 3] = d.data[i];
          d.data[i] = d.data[i + 1] = d.data[i + 2] = 0;
        }
        x.putImageData(d, 0, 0);
      }
    }
    // foliage, graded once: desaturate toward luma, multiply tint, soften in rain
    const fg = foliageGrade(phase, kind);
    const foliage = canvas(WX_ROI.w, WX_ROI.h);
    {
      const x = foliage.getContext("2d", { willReadFrequently: true });
      if (x) {
        x.drawImage(img.foliage, 0, 0);
        const d = x.getImageData(0, 0, WX_ROI.w, WX_ROI.h);
        const p = d.data;
        for (let i = 0; i < p.length; i += 4) {
          const l = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
          for (let k = 0; k < 3; k++)
            p[i + k] = (p[i + k] * (1 - fg.desat) + l * fg.desat) * fg.tint[k];
        }
        x.putImageData(d, 0, 0);
        if (fg.soften > 0) {
          const half = canvas(WX_ROI.w >> 1, WX_ROI.h >> 1);
          const hx = half.getContext("2d");
          if (hx) {
            hx.drawImage(foliage, 0, 0, half.width, half.height);
            x.globalAlpha = fg.soften;
            x.drawImage(half, 0, 0, WX_ROI.w, WX_ROI.h);
            x.globalAlpha = 1;
          }
        }
      }
    }
    // room grade: flat tint + sun-patch removal (dimmed and cooled), at half resolution
    const rg = roomGrade(phase, kind, storm);
    const gradeBase = canvas(GRADE_W, GRADE_H);
    {
      const x = gradeBase.getContext("2d");
      if (x) {
        x.fillStyle = rgba([
          rg.tint[0] * 255,
          rg.tint[1] * 255,
          rg.tint[2] * 255,
        ]);
        x.fillRect(0, 0, GRADE_W, GRADE_H);
        if (img.sun && rg.sun > 0) {
          const sc = canvas(
            img.sun.naturalWidth || 360,
            img.sun.naturalHeight || 225,
          );
          const sx = sc.getContext("2d", { willReadFrequently: true });
          if (sx) {
            sx.drawImage(img.sun, 0, 0);
            const sd = sx.getImageData(0, 0, sc.width, sc.height);
            const cool = sx.createImageData(sc.width, sc.height);
            for (let i = 0; i < sd.data.length; i += 4) {
              const dim = (sd.data[i + 3] / 255) * 0.45 * rg.sun;
              sd.data[i] = sd.data[i + 1] = sd.data[i + 2] = 0;
              sd.data[i + 3] = dim * 255;
              cool.data[i] = rg.sunCool[0] * 255;
              cool.data[i + 1] = rg.sunCool[1] * 255;
              cool.data[i + 2] = rg.sunCool[2] * 255;
              cool.data[i + 3] = dim * 0.5 * 255;
            }
            sx.putImageData(sd, 0, 0);
            const cc = canvas(sc.width, sc.height);
            cc.getContext("2d")?.putImageData(cool, 0, 0);
            // pixel-aligned with the half-res grade canvas: the map is the crop x320..1040, y100..800 at half size
            x.drawImage(sc, WX_SUN_CROP.x / 2, WX_SUN_CROP.y / 2);
            x.drawImage(cc, WX_SUN_CROP.x / 2, WX_SUN_CROP.y / 2);
          }
        }
      }
    }
    // static ari silhouette on the half-res crop grid
    const ariC = canvas(WX_CROP.w / 2, WX_CROP.h / 2);
    ariC.getContext("2d")?.drawImage(img.ari, 0, 0);

    let haze: HTMLCanvasElement | null = null;
    let layout: RainLayout | null = null;
    let streakSpr: Record<Depth, HTMLCanvasElement> | null = null;
    let hiAtlas: HTMLCanvasElement | null = null;
    if (kind === "rain") {
      layout = buildRainLayout(storm);
      const night = phase === "night" ? 0.8 : 1;
      // wet-glass haze + two soft diagonal sheen bands, static
      haze = canvas(WX_ROI.w, WX_ROI.h);
      const hx = haze.getContext("2d");
      if (hx) {
        hx.fillStyle = rgba(amb, 0.035);
        hx.fillRect(0, 0, WX_ROI.w, WX_ROI.h);
        // bands of constant 0.55 x + 0.84 y = c0 (as the v1 prototype); K maps c0 to a gradient offset
        const K = 560;
        const band = (c0: number, w: number, a: number) => {
          const g = hx.createLinearGradient(0, 0, 0.55 * K, 0.84 * K);
          const o = (c: number) => Math.max(0, Math.min(1, c / (1.0081 * K)));
          g.addColorStop(o(c0 - w), rgba(amb, 0));
          g.addColorStop(o(c0), rgba(amb, a));
          g.addColorStop(o(c0 + w), rgba(amb, 0));
          return g;
        };
        hx.fillStyle = band(330, 46, 0.05 * night);
        hx.fillRect(0, 0, WX_ROI.w, WX_ROI.h);
        hx.fillStyle = band(470, 22, 0.04 * night);
        hx.fillRect(0, 0, WX_ROI.w, WX_ROI.h);
      }
      // pre-rotated streak sprites, one per depth, drawn scaled to each streak's length
      streakSpr = {} as Record<Depth, HTMLCanvasElement>;
      (Object.keys(DEPTHS) as Depth[]).forEach((dk) => {
        const d = DEPTHS[dk];
        const L = d.len[1];
        const w = Math.ceil(L * layout!.tanA) + 8;
        const c = canvas(w, L + 8);
        const x = c.getContext("2d");
        if (x) {
          const g = x.createLinearGradient(4, 4, 4 + L * layout!.tanA, 4 + L);
          const col = dk === "far" ? mixc(amb, [0, 0, 0], 0.08) : amb;
          g.addColorStop(0, rgba(col, 0));
          g.addColorStop(1, rgba(col, d.alpha * night));
          x.strokeStyle = g;
          x.lineWidth = d.width;
          x.lineCap = "round";
          x.beginPath();
          x.moveTo(4, 4);
          x.lineTo(4 + L * layout!.tanA, 4 + L);
          x.stroke();
        }
        streakSpr![dk] = c;
      });
      // highlight row of the bead atlas tinted: phase ambient, warming toward the lamp colour
      const hi = canvas(SPR_CELL.w * SPR_CELL.n, SPR_CELL.h);
      const hxx = hi.getContext("2d", { willReadFrequently: true });
      if (hxx) {
        hxx.drawImage(
          img.drops,
          0,
          SPR_CELL.h,
          SPR_CELL.w * SPR_CELL.n,
          SPR_CELL.h,
          0,
          0,
          SPR_CELL.w * SPR_CELL.n,
          SPR_CELL.h,
        );
        const d = hxx.getImageData(0, 0, hi.width, hi.height);
        const col = mixc(amb, LAMP_COLOR, LAMP[phase] * 0.5);
        for (let i = 0; i < d.data.length; i += 4) {
          d.data[i] = col[0];
          d.data[i + 1] = col[1];
          d.data[i + 2] = col[2];
        }
        hxx.putImageData(d, 0, 0);
        hiAtlas = hi;
      }
    }
    return {
      maskC,
      back,
      front,
      frontAlpha: kind === "rain" ? (storm ? 1 : 0.8) : 0.92,
      foliage,
      haze,
      gradeBase,
      ariC,
      layout,
      streakSpr,
      bodyAtlas: img.drops ?? null,
      hiAtlas,
    };
  };

  const tile = (
    c: CanvasRenderingContext2D,
    tileC: HTMLCanvasElement,
    shift: number,
    alpha: number,
  ) => {
    const x0 = -shift * TILE_DRAW_W;
    c.globalAlpha = alpha;
    c.drawImage(tileC, x0, 0, TILE_DRAW_W, WX_ROI.h);
    c.drawImage(tileC, x0 + TILE_DRAW_W, 0, TILE_DRAW_W, WX_ROI.h);
    c.globalAlpha = 1;
  };

  const renderAt = (ts: number) => {
    if (!gctx || !built) return;
    const b = built;
    const c = gctx;
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
    c.clearRect(0, 0, WX_ROI.w, WX_ROI.h);
    tile(c, b.back, cloudShift("back", ts), 1);
    tile(c, b.front, cloudShift("front", ts), b.frontAlpha);
    if (storm) {
      const f = lightning(ts);
      if (f > 0) {
        c.fillStyle = "rgba(226,234,255," + (f * 0.3).toFixed(3) + ")";
        c.fillRect(0, 0, WX_ROI.w, WX_ROI.h);
      }
    }
    c.drawImage(b.foliage, 0, 0);
    if (b.layout && b.streakSpr && b.bodyAtlas && b.hiAtlas && b.haze) {
      const lay = b.layout;
      c.drawImage(b.haze, 0, 0);
      for (const s of lay.streaks) {
        const p = streakPos(s, ts, lay.tanA);
        const spr = b.streakSpr[s.depth];
        const k = s.len / DEPTHS[s.depth].len[1];
        c.drawImage(
          spr,
          p.x - 4 * k,
          p.y - 4 * k,
          spr.width * k,
          spr.height * k,
        );
      }
      for (const bd of lay.beads) {
        const sx = bd.spr * SPR_CELL.w;
        c.drawImage(
          b.bodyAtlas,
          sx,
          0,
          SPR_CELL.w,
          SPR_CELL.h,
          bd.x - DROP_W / 2,
          bd.y - DROP_H / 2,
          DROP_W,
          DROP_H,
        );
        c.globalAlpha = Math.min(1, beadSparkle(bd, ts));
        c.drawImage(
          b.hiAtlas,
          sx,
          0,
          SPR_CELL.w,
          SPR_CELL.h,
          bd.x - DROP_W / 2,
          bd.y - DROP_H / 2,
          DROP_W,
          DROP_H,
        );
        c.globalAlpha = 1;
      }
      const amb = AMBIENT[phase];
      for (const r of lay.rivulets) {
        const head = rivuletPos(r, ts);
        const f = rivuletFade(head.u);
        if (f < 0.02) continue;
        // trail: a short polyline behind the head, tapering, with a faint dark edge
        const seg = 7;
        for (let i = 0; i < seg; i++) {
          const y0 = head.y - (r.trail * i) / seg;
          const y1 = head.y - (r.trail * (i + 1)) / seg;
          const xa =
            r.x +
            r.amp *
              RIVULET_AMP_SCALE *
              Math.sin((2 * Math.PI * y0) / r.wave + r.phase * 6.2832);
          const xb =
            r.x +
            r.amp *
              RIVULET_AMP_SCALE *
              Math.sin((2 * Math.PI * y1) / r.wave + r.phase * 6.2832);
          const fall = 1 - i / seg;
          c.lineCap = "round";
          c.strokeStyle = "rgba(0,0,0," + (0.07 * f * fall).toFixed(3) + ")";
          c.lineWidth = RIVULET_EDGE_W;
          c.beginPath();
          c.moveTo(xa + 0.6, y0);
          c.lineTo(xb + 0.6, y1);
          c.stroke();
          c.strokeStyle = rgba(amb, 0.2 * f * fall);
          c.lineWidth = RIVULET_CORE_W;
          c.beginPath();
          c.moveTo(xa, y0);
          c.lineTo(xb, y1);
          c.stroke();
        }
        const sx = r.spr * SPR_CELL.w;
        c.globalAlpha = f;
        c.drawImage(
          b.bodyAtlas,
          sx,
          0,
          SPR_CELL.w,
          SPR_CELL.h,
          head.x - DROP_W / 2,
          head.y - DROP_H / 2,
          DROP_W,
          DROP_H,
        );
        c.drawImage(
          b.hiAtlas,
          sx,
          0,
          SPR_CELL.w,
          SPR_CELL.h,
          head.x - DROP_W / 2,
          head.y - DROP_H / 2,
          DROP_W,
          DROP_H,
        );
        c.globalAlpha = 1;
      }
    }
    // clip to the baked glass, then cut out whatever of Ari moves
    c.globalCompositeOperation = "destination-in";
    c.drawImage(b.maskC, 0, 0);
    if (occ?.active) {
      c.globalCompositeOperation = "destination-out";
      c.drawImage(
        occ.canvas,
        0,
        0,
        occ.canvas.width,
        occ.canvas.height,
        WX_CROP.x - WX_ROI.x,
        WX_CROP.y - WX_ROI.y,
        WX_CROP.w,
        WX_CROP.h,
      );
    }
    c.globalCompositeOperation = "source-over";
  };

  const renderGrade = () => {
    if (!rctx || !built) return;
    const c = rctx;
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, GRADE_W, GRADE_H);
    c.drawImage(built.gradeBase, 0, 0);
    c.globalCompositeOperation = "destination-out";
    c.drawImage(built.ariC, WX_CROP.x / 2, WX_CROP.y / 2);
    if (occ?.active) c.drawImage(occ.canvas, WX_CROP.x / 2, WX_CROP.y / 2);
    c.globalCompositeOperation = "source-over";
  };

  const draw = (ts: number) => {
    const changed = occ ? occ.update() : false;
    renderAt(ts);
    if (changed || lastStep < 0) renderGrade();
  };

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    if (!lastTs) lastTs = now;
    t += Math.min((now - lastTs) / 1000, 1);
    lastTs = now;
    const step = Math.floor(t * WX_FPS);
    const moved = occ ? occ.update() : false;
    if (step === lastStep && !moved) return;
    const first = lastStep < 0;
    lastStep = step;
    renderAt(step / WX_FPS);
    if (moved || first) renderGrade();
  };
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastTs = 0;
  };
  const apply = () => {
    if (destroyed || !built) return;
    stop();
    if (mode === "live") {
      raf = requestAnimationFrame(tick);
      return;
    }
    if (mode === "static") t = WX_STATIC_T;
    lastStep = -1;
    draw(Math.floor(t * WX_FPS) / WX_FPS);
  };

  const urls = weatherAssetUrls(phase, kind);
  const keys = Object.keys(urls);
  Promise.all(keys.map((k) => load(urls[k])))
    .then((imgs) => {
      if (destroyed) return;
      const m: Record<string, HTMLImageElement> = {};
      keys.forEach((k, i) => (m[k] = imgs[i]));
      built = build(m);
      occ = frame ? createOccluder(frame) : null;
      lastStep = -1;
      apply();
      opts.onReady?.();
    })
    .catch(() => undefined); // a failed asset leaves the plain still (nothing drawn)

  return {
    setMode(m) {
      if (m === mode) return;
      mode = m;
      apply();
    },
    renderAt,
    destroy() {
      destroyed = true;
      stop();
      occ?.destroy();
      occ = null;
      built = null;
    },
  };
}

function mixc(a: RGB, b: RGB, k: number): RGB {
  return [
    a[0] * (1 - k) + b[0] * k,
    a[1] * (1 - k) + b[1] * k,
    a[2] * (1 - k) + b[2] * k,
  ];
}
