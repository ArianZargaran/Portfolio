/**
 * Weather overlay motion: the layout of the rain (streaks, beads, rivulets)
 * and every motion as an exact periodic function of time.
 *
 * Seamless looping by construction. All motion is a function of t in seconds
 * and repeats exactly every WX_PERIOD_S (96 s): streaks travel an integer
 * number of path lengths per period, clouds an integer number of tile widths,
 * bead sparkle and rivulets have periods that divide 96 (4, 6, 8, 12, 16, 24,
 * 32, 48, 96 s), and a storm's lightning is a pulse train with a 32 s period.
 * There is no wrap or reset anywhere, so frame(t) === frame(t + 96) and the
 * step across the wrap equals every other step (weather-motion.test.ts).
 * The layout is seeded, so server, test and client agree.
 */
import { WX_PERIOD_S, WX_ROI } from "./weather";

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Depth = "far" | "mid" | "near";
export const DEPTHS: Record<
  Depth,
  {
    count: number;
    len: [number, number];
    width: number;
    alpha: number;
    cycles: number[];
  }
> = {
  far: {
    count: 36,
    len: [26, 38],
    width: 0.9,
    alpha: 0.2,
    cycles: [50, 52, 54, 56],
  },
  mid: {
    count: 22,
    len: [38, 56],
    width: 1.25,
    alpha: 0.28,
    cycles: [80, 84, 88, 90],
  },
  near: {
    count: 10,
    len: [60, 88],
    width: 1.8,
    alpha: 0.38,
    cycles: [120, 126, 128, 132],
  },
};
export const SPAN = WX_ROI.h + 2 * 100;

export interface Streak {
  depth: Depth;
  /** Start of the path along its axis (px), x at u = 0. */
  xs: number;
  u0: number;
  cycles: number;
  len: number;
}
export interface Bead {
  x: number;
  y: number;
  /** Index into the sprite atlas (drops.webp). */
  spr: number;
  /** Sparkle period (s, divides 96) and phase (0..1). */
  period: number;
  phase: number;
}
export interface Rivulet {
  x: number;
  amp: number;
  wave: number;
  period: number;
  phase: number;
  spr: number;
  trail: number;
}
export interface RainLayout {
  tanA: number;
  streaks: Streak[];
  beads: Bead[];
  rivulets: Rivulet[];
}
export const SPARKLE_PERIODS = [4, 6, 8, 12, 16, 24, 32, 48];
export const RIVULET_PERIODS = [24, 32, 48, 96];

export function buildRainLayout(storm = false): RainLayout {
  const rnd = mulberry32(storm ? 90125 : 4711);
  const pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const tanA = storm ? 0.26 : 0.16;
  const mult = storm ? 1.8 : 1;
  const streaks: Streak[] = [];
  (Object.keys(DEPTHS) as Depth[]).forEach((depth) => {
    const d = DEPTHS[depth];
    const n = Math.round(d.count * mult);
    for (let i = 0; i < n; i++)
      streaks.push({
        depth,
        xs: -SPAN * tanA + rnd() * (WX_ROI.w + SPAN * tanA),
        u0: rnd() * SPAN,
        cycles: pick(d.cycles),
        len: d.len[0] + rnd() * (d.len[1] - d.len[0]),
      });
  });
  // beads: tiny many, a few mid, a few large (sprite indexes 0-7); rejection-sampled so they don't pile up
  const beads: Bead[] = [];
  const radius = [1.7, 2.3, 3, 3.7, 4.8, 6, 7.4, 9];
  const weights = [18, 16, 12, 9, 6, 4, 2, 1];
  const wsum = weights.reduce((a, b) => a + b, 0);
  const total = Math.round(110 * (storm ? 1.25 : 1));
  for (let tries = 0; beads.length < total && tries < 4000; tries++) {
    let r = rnd() * wsum;
    let spr = 0;
    while (spr < 7 && r > weights[spr]) r -= weights[spr++];
    const x = 6 + rnd() * (WX_ROI.w - 12);
    const y = 6 + rnd() * (WX_ROI.h - 12);
    const ok = beads.every(
      (b) => Math.hypot(b.x - x, b.y - y) > radius[b.spr] + radius[spr] + 3,
    );
    if (!ok) continue;
    beads.push({ x, y, spr, period: pick(SPARKLE_PERIODS), phase: rnd() });
  }
  const rivulets: Rivulet[] = [];
  const nr = storm ? 11 : 8;
  for (let i = 0; i < nr; i++)
    rivulets.push({
      x: 20 + rnd() * (WX_ROI.w - 40),
      amp: 3 + rnd() * 5,
      wave: 60 + rnd() * 70,
      period: pick(RIVULET_PERIODS),
      phase: rnd(),
      spr: rnd() < 0.45 ? 9 : 8,
      trail: 46 + rnd() * 70,
    });
  return { tanA, streaks, beads, rivulets };
}

/** Position of a streak's top at time t: its axis coordinate u in [-100, SPAN-100). */
export function streakPos(s: Streak, t: number, tanA: number) {
  const u =
    (((s.u0 + (s.cycles * SPAN * t) / WX_PERIOD_S) % SPAN) + SPAN) % SPAN;
  return { x: s.xs + u * tanA, y: u - 100 };
}
/** Highlight strength of a bead, 0.56..1, a pure sinusoid of period b.period. */
export const beadSparkle = (b: Bead, t: number) =>
  0.78 + 0.22 * Math.sin(2 * Math.PI * (t / b.period + b.phase));
/** Progress 0..1 of a rivulet head along the glass; period divides 96. */
export const rivuletU = (r: Rivulet, t: number) =>
  (((t / r.period + r.phase) % 1) + 1) % 1;
/** Fade of a rivulet: 0 at both ends of its run (so the wrap is invisible), 1 mid-run. */
export const rivuletFade = (u: number) => Math.pow(Math.sin(Math.PI * u), 0.6);
export const rivuletPos = (r: Rivulet, t: number) => {
  const u = rivuletU(r, t);
  const y = -24 + u * (WX_ROI.h + 48);
  return {
    x: r.x + r.amp * Math.sin((2 * Math.PI * y) / r.wave + r.phase * 6.2832),
    y,
    u,
  };
};
/** Horizontal cloud drift in tile fractions: back = 1 tile / period, front = 2 (parallax). */
export const cloudShift = (layer: "back" | "front", t: number) =>
  ((layer === "back" ? 1 : 2) * (t / WX_PERIOD_S)) % 1;
/** Storm lightning: a 32 s pulse train; 0..1, a fast rise then decay over 0.5 s. */
export function lightning(t: number) {
  const x = (t % 32) - 26.4;
  if (x < 0 || x > 0.5) return 0;
  return x < 0.06 ? x / 0.06 : Math.exp(-(x - 0.06) * 7);
}
