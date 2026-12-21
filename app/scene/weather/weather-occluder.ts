/**
 * Live character occlusion for the weather overlay.
 *
 * The hero clips (typing loop, nod, S1a, S1b, T2, T6, S5) are crops of the
 * full composite baked over the clear window, so while one plays, Ari's head,
 * headphones, shoulders and raised hands move over window glass the overlay
 * repaints. Instead of a hand-made union mask per clip (which carves a
 * clear-sky halo wherever he MIGHT go), the occluder asks the pixels: every
 * video frame it paints the still plus the visible clip(s) into a half-
 * resolution canvas over the clips' common crop (x144..784, y272..848) and
 * compares that with the still alone. Pixels that differ are Ari (or the
 * screen) moving, they are dilated one half-res pixel and handed to the
 * overlay as a cut-out for BOTH the window layer and the room grade. What
 * does not move is already in the baked masks (mask.webp / ari.webp). No
 * per-clip data, so a clip added later is covered too, and it works at every
 * stage size (it works in composition coordinates, not screen pixels).
 *
 * It only reads same-origin pixels (blob: clips, /scene stills). If a read
 * ever throws, it fails safe: the whole crop is cut out while a clip plays.
 */
import { WX_CROP } from "./weather";

export const OCC_W = WX_CROP.w / 2;
export const OCC_H = WX_CROP.h / 2;
/** Max channel difference (0-255, at half resolution) that counts as "not the still". */
export const OCC_THRESHOLD = 26;

const parseRect = (s: string | undefined) => {
  const p = (s ?? "").split(",").map(Number);
  return p.length === 4 && p.every(Number.isFinite)
    ? { x: p[0], y: p[1], w: p[2], h: p[3] }
    : null;
};

export interface Occluder {
  /** Re-reads the visible clips; true when the cut-out changed. */
  update(): boolean;
  /** The cut-out, OCC_W x OCC_H, alpha = 1 where Ari moves; drawn at the crop origin. */
  readonly canvas: HTMLCanvasElement;
  /** True while the cut-out has anything in it. */
  readonly active: boolean;
  destroy(): void;
}

export function createOccluder(frame: HTMLElement): Occluder {
  const mk = () => {
    const c = document.createElement("canvas");
    c.width = OCC_W;
    c.height = OCC_H;
    return c;
  };
  const cvRef = mk();
  const cvCur = mk();
  const cvDyn = mk();
  const rctx = cvRef.getContext("2d", { willReadFrequently: true });
  const cctx = cvCur.getContext("2d", { willReadFrequently: true });
  const dctx = cvDyn.getContext("2d");
  let ref: Uint8ClampedArray | null = null;
  let refKey = "";
  let sig = "";
  let active = false;
  let failed = false;
  const mask = new Uint8Array(OCC_W * OCC_H);
  const dil = new Uint8Array(OCC_W * OCC_H);
  const out = dctx ? dctx.createImageData(OCC_W, OCC_H) : null;

  const clear = () => {
    dctx?.clearRect(0, 0, OCC_W, OCC_H);
    active = false;
  };
  const still = () =>
    frame.querySelector<HTMLImageElement>("img.scene-still_img");

  const ensureRef = () => {
    const img = still();
    if (!img || !img.complete || !img.naturalWidth || !rctx) return false;
    const key = img.currentSrc || img.src;
    if (ref && key === refKey) return true;
    rctx.clearRect(0, 0, OCC_W, OCC_H);
    rctx.drawImage(
      img,
      0,
      0,
      img.naturalWidth,
      img.naturalHeight,
      -WX_CROP.x / 2,
      -WX_CROP.y / 2,
      720,
      450,
    );
    ref = rctx.getImageData(0, 0, OCC_W, OCC_H).data;
    refKey = key;
    return true;
  };

  return {
    canvas: cvDyn,
    get active() {
      return active;
    },
    update() {
      const vids = Array.from(
        frame.querySelectorAll<HTMLVideoElement>(
          'video.hero_clip[data-clip="base"], video.hero_clip[data-on]',
        ),
      ).filter((v) => v.readyState >= 2 && v.videoWidth > 0);
      if (!vids.length) {
        sig = "";
        if (!active) return false;
        clear();
        return true;
      }
      const next = vids
        .map((v) => (v.dataset.clip ?? "") + ":" + v.currentTime.toFixed(3))
        .join("|");
      if (next === sig) return false;
      sig = next;
      if (!dctx || !cctx || !out) return false;
      if (failed) {
        dctx.fillStyle = "#000";
        dctx.fillRect(0, 0, OCC_W, OCC_H);
        const was = active;
        active = true;
        return !was;
      }
      try {
        if (!ensureRef() || !ref) return false;
        cctx.drawImage(cvRef, 0, 0);
        for (const v of vids) {
          const r = parseRect(
            v.closest<HTMLElement>("[data-rect]")?.dataset.rect,
          );
          if (!r) continue;
          cctx.drawImage(
            v,
            (r.x - WX_CROP.x) / 2,
            (r.y - WX_CROP.y) / 2,
            r.w / 2,
            r.h / 2,
          );
        }
        const cur = cctx.getImageData(0, 0, OCC_W, OCC_H).data;
        let any = false;
        for (let i = 0, p = 0; p < mask.length; p++, i += 4) {
          const d = Math.max(
            Math.abs(cur[i] - ref[i]),
            Math.abs(cur[i + 1] - ref[i + 1]),
            Math.abs(cur[i + 2] - ref[i + 2]),
          );
          const hit = d > OCC_THRESHOLD ? 1 : 0;
          mask[p] = hit;
          if (hit) any = true;
        }
        if (!any) {
          const was = active;
          clear();
          return was;
        }
        // 3x3 dilation (one half-res pixel = 2 composition px)
        for (let y = 0; y < OCC_H; y++)
          for (let x = 0; x < OCC_W; x++) {
            let m = 0;
            for (
              let yy = Math.max(0, y - 1);
              yy <= Math.min(OCC_H - 1, y + 1) && !m;
              yy++
            )
              for (
                let xx = Math.max(0, x - 1);
                xx <= Math.min(OCC_W - 1, x + 1);
                xx++
              )
                if (mask[yy * OCC_W + xx]) {
                  m = 1;
                  break;
                }
            dil[y * OCC_W + x] = m;
          }
        const px = out.data;
        for (let p = 0; p < dil.length; p++) {
          const o = p * 4;
          px[o] = px[o + 1] = px[o + 2] = 0;
          px[o + 3] = dil[p] ? 255 : 0;
        }
        dctx.putImageData(out, 0, 0);
        active = true;
        return true;
      } catch {
        failed = true;
        sig = "";
        return false;
      }
    },
    destroy() {
      ref = null;
      sig = "";
      clear();
    },
  };
}
