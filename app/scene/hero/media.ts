/**
 * Where the hero motion sits in the 1440x900 laptop composition, and when
 * the client may load it. The clip is a crop of the full composite (plate,
 * shadows, screen, spill, character, occluders, armrest, in the locked
 * order) with a margin of static pixels on every side, so it can be laid
 * over the still with a feathered edge and no seam. See docs/hero-encoding.md.
 */
import RECTS from "../../../scripts/hero/hero-rects.json";

export const HERO_COMPOSITION = { width: 1440, height: 900 } as const;

/** Crop rect in composition px: x, y, w, h (multiples of 16). */
export interface HeroRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * The crop of every installed clip (typing, nod, S1a, T6, S1b, T2). Read from
 * scripts/hero/hero-rects.json, the one source the bake scripts read too.
 */
export const HERO_RECT: HeroRect = RECTS.default;

/**
 * Families that bake at their own, wider crop (e.g. the shipped, locked S5
 * phone check v45 needs the phone at x638-716, outside HERO_RECT). A family
 * not listed here uses HERO_RECT.
 */
export const FAMILY_RECTS: Readonly<Record<string, HeroRect>> = RECTS.families;

/** Feather of the clip edge in clip px; the static margin is >= 20 px. */
export const HERO_FEATHER_PX = 12;

/** Box of the clip as % of the composition (positions the <video>s). */
export const heroBoxPercent = (r = HERO_RECT, c = HERO_COMPOSITION) => ({
  left: `${((r.x / c.width) * 100).toFixed(4)}%`,
  top: `${((r.y / c.height) * 100).toFixed(4)}%`,
  width: `${((r.w / c.width) * 100).toFixed(4)}%`,
  height: `${((r.h / c.height) * 100).toFixed(4)}%`,
});

/**
 * Style of one hero layer: the box of its crop as % of the composition and
 * the feather of its mask as % of that box. Every clip with the same crop
 * shares a layer (the base loop and the installed clips share HERO_RECT's),
 * and the feather mask is on the layer, so a clip is never stretched into
 * another clip's box and the installed clips render as they always did.
 */
export const heroLayerStyle = (
  r: HeroRect = HERO_RECT,
  c = HERO_COMPOSITION,
): Record<string, string> => ({
  ...heroBoxPercent(r, c),
  "--hero-feather-x": `${((HERO_FEATHER_PX / r.w) * 100).toFixed(3)}%`,
  "--hero-feather-y": `${((HERO_FEATHER_PX / r.h) * 100).toFixed(3)}%`,
});

/** Stable key of a crop, used as the layer id (data-rect). */
export const heroRectKey = (r: HeroRect = HERO_RECT): string =>
  `${r.x},${r.y},${r.w},${r.h}`;

export interface MotionEnv {
  reducedMotion: boolean;
  /** Laptop composition visible (min-width: 1025px). */
  laptop: boolean;
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * The still stays alone (no media requested) for reduced motion, the
 * tablet/mobile compositions (no motion spec yet), Save-Data, and 2G.
 */
export function motionAllowed(env: MotionEnv): boolean {
  if (env.reducedMotion || !env.laptop) return false;
  if (env.saveData) return false;
  if (env.effectiveType && /(^|-)2g$/.test(env.effectiveType)) return false;
  return true;
}
