/**
 * Weather overlay: vocabulary mapping and the per-phase look, as plain data.
 * Pure (no DOM), so the server-free tests and the engine share one source.
 *
 * What the overlay is: a client-only layer over the laptop composition
 * (1440x900) that repaints the window (overcast sky, wet foliage, rain) and
 * grades the room (overcast light, no sun patches) for `cloudy` and `rain`
 * (`storm` is a heavier rain). `clear` (and snow/fog, not painted yet) has no
 * overlay and never requests its chunk or textures. See docs/weather-overlay.md.
 */
import type { TimeOfDay } from "~/scene/vocab";

export { isStorm, weatherKind, type WeatherKind } from "./weather-kind";
import type { WeatherKind } from "./weather-kind";

/** Window glass box in the 1440x900 composition (bbox of mask.webp). */
export const WX_ROI = { x: 124, y: 76, w: 372, h: 404 } as const;
/** Grid of ari.webp and of the live character diff: x144..784, y272..848 at half resolution. */
export const WX_CROP = { x: 144, y: 272, w: 640, h: 576 } as const;
/** Crop of the baked sun-patch maps (sun-<phase>.webp, stored at half size). */
export const WX_SUN_CROP = { x: 320, y: 100, w: 720, h: 700 } as const;
export const WX_COMP = { w: 1440, h: 900 } as const;
/** Every periodic motion repeats exactly every WX_PERIOD_S seconds. */
export const WX_PERIOD_S = 96;
export const WX_FPS = 12;
/** The one frame drawn under reduced motion / Save-Data / a still-only visit. */
export const WX_STATIC_T = 246 / WX_FPS;
export const WX_BASE = "/weather";

export type RGB = readonly [number, number, number];
const mix = (a: RGB, b: RGB, k: number): RGB => [
  a[0] * (1 - k) + b[0] * k,
  a[1] * (1 - k) + b[1] * k,
  a[2] * (1 - k) + b[2] * k,
];
const mul = (a: RGB, b: RGB): RGB => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const scale = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];

/** Light / mid / dark cloud tones per phase (RGB 0-255). */
const PAL: Record<TimeOfDay, [RGB, RGB, RGB]> = {
  dawn: [
    [214, 196, 208],
    [172, 154, 172],
    [128, 114, 138],
  ],
  morning: [
    [208, 212, 218],
    [170, 178, 190],
    [130, 140, 156],
  ],
  noon: [
    [218, 226, 236],
    [178, 190, 206],
    [138, 152, 172],
  ],
  afternoon: [
    [228, 221, 212],
    [188, 181, 174],
    [148, 142, 140],
  ],
  "golden-hour": [
    [236, 216, 192],
    [194, 172, 154],
    [146, 128, 122],
  ],
  dusk: [
    [206, 176, 196],
    [152, 128, 164],
    [106, 90, 130],
  ],
  night: [
    [70, 80, 106],
    [46, 53, 76],
    [28, 32, 52],
  ],
};
/** Light tint of the glass highlights / streaks (phase ambient), warm lamp specular strength. */
export const AMBIENT: Record<TimeOfDay, RGB> = {
  dawn: [236, 214, 226],
  morning: [226, 232, 240],
  noon: [232, 240, 250],
  afternoon: [240, 234, 226],
  "golden-hour": [250, 230, 200],
  dusk: [232, 205, 226],
  night: [150, 165, 205],
};
export const LAMP: Record<TimeOfDay, number> = {
  dawn: 0,
  morning: 0,
  noon: 0,
  afternoon: 0,
  "golden-hour": 0.15,
  dusk: 0.55,
  night: 0.95,
};
export const LAMP_COLOR: RGB = [255, 196, 130];

const DAY: ReadonlySet<TimeOfDay> = new Set(["morning", "noon", "afternoon"]);

/** The three cloud tones for a phase and kind (rain: darker, flatter, and
    less blue by day than v1 so morning/noon don't turn cold; storm darker still). */
export function skyPalette(
  phase: TimeOfDay,
  kind: WeatherKind,
  storm = false,
): [RGB, RGB, RGB] {
  const [L, M, D] = PAL[phase];
  const dim = phase === "night" || phase === "dusk";
  if (kind === "cloudy") {
    const [t1, t2] = dim ? [0.12, 0.2] : [0.4, 0.45];
    return [L, mix(M, L, t1), mix(D, M, t2)];
  }
  const k = phase === "night" ? 0.3 : 0.42;
  const cool: RGB =
    phase === "night"
      ? [0.95, 0.99, 1.05]
      : DAY.has(phase)
        ? [0.985, 0.99, 1.012] // v2: v1's [0.96, 0.985, 1.03] read blue at morning/noon
        : [0.96, 0.985, 1.03];
  const f = (a: RGB, b: RGB) => mul(mix(a, b, k), cool);
  let out: [RGB, RGB, RGB] = [
    f(L, scale(M, 0.98)),
    f(M, D),
    f(D, scale(D, 0.8)),
  ];
  if (phase === "dusk" || phase === "dawn")
    out = out.map((c) => mix(c, [mean(c), mean(c), mean(c)], 0.28)) as [
      RGB,
      RGB,
      RGB,
    ];
  if (storm) out = out.map((c) => scale(c, 0.85)) as [RGB, RGB, RGB];
  return out;
}
const mean = (c: RGB) => (c[0] + c[1] + c[2]) / 3;

/** Exterior foliage / fence under the overcast: multiply tint, desaturation, softening (rain). */
export function foliageGrade(phase: TimeOfDay, kind: WeatherKind) {
  const rain = kind === "rain";
  let tint: RGB = rain ? [0.82, 0.86, 0.94] : [0.93, 0.94, 0.975];
  if (phase === "night") tint = mul(tint, [1, 1, 1.02]);
  if (phase === "golden-hour" || phase === "afternoon")
    tint = mul(tint, [1, 0.99, 0.99]);
  return { tint, desat: rain ? 0.3 : 0.1, soften: rain ? 0.5 : 0 };
}

/**
 * Room grade, a multiplier image (multiply blend) over the whole stage: one
 * flat tint (the overcast light; v2 keeps cloudy warm so wall and wood don't
 * go flat grey, and rain only slightly cool) plus the baked sun-patch map
 * (sun-<phase>.webp) dimmed and cooled so the sunlit wall/floor/desk patches
 * match their shade. The character is cut out of it (the skin never takes
 * the grade).
 */
export function roomGrade(phase: TimeOfDay, kind: WeatherKind, storm = false) {
  const CLOUDY: Record<TimeOfDay, RGB> = {
    dawn: [0.985, 0.98, 0.985],
    morning: [0.975, 0.972, 0.962],
    noon: [0.972, 0.968, 0.955],
    afternoon: [0.975, 0.97, 0.958],
    "golden-hour": [0.98, 0.97, 0.95],
    dusk: [0.99, 0.985, 0.985],
    night: [0.99, 0.99, 0.995],
  };
  const RAIN: Record<TimeOfDay, RGB> = {
    dawn: [0.965, 0.965, 0.975],
    morning: [0.945, 0.95, 0.955],
    noon: [0.94, 0.945, 0.95],
    afternoon: [0.945, 0.95, 0.955],
    "golden-hour": [0.955, 0.95, 0.945],
    dusk: [0.975, 0.97, 0.975],
    night: [0.975, 0.98, 0.99],
  };
  const SUN: Record<TimeOfDay, number> = {
    dawn: 0.8,
    morning: 1,
    noon: 1,
    afternoon: 1,
    "golden-hour": 0.9,
    dusk: 0.6,
    night: 0,
  };
  const base = kind === "rain" ? RAIN[phase] : CLOUDY[phase];
  return {
    tint: storm ? scale(base, 0.965) : base,
    /** 0..1 of the baked patch-removal map to apply (1 = patch matches its shade). */
    sun: SUN[phase] * (kind === "rain" ? 0.95 : 0.9),
    /** Colour the removed light is pulled toward (cool, multiply-style). */
    sunCool: [0.82, 0.9, 1] as RGB,
  };
}

/** Phases that have a sun-patch map (not night). */
export const hasSunMap = (phase: TimeOfDay) => phase !== "night";
