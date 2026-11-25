/**
 * Hero character packs (Ari card t1046s5717): which painted laptop still,
 * and which hero motion, shows for the scene resolveScene() picked.
 *
 * A pack is one painted character in the V12 room at one phase/weather:
 * the 1440x900 laptop still (srcSet + its text alternative) and, when it
 * has been animated, the hero motion painted for that still. Today only the
 * dusk/clear pack exists (LOCK_PAINTED_CHAR_STILL_POLISH_V5 + the V5.1/5.2
 * typing loops and the S1a/T6/E2 clips), so every scene falls back to it
 * and the hero looks exactly as it did before the wiring.
 *
 * Adding a morning, noon or night pack later = its still files under
 * public/scene/<dir>/ plus ONE entry in HERO_PACKS below (with
 * `motion: null` until it has its own clips: a still-only pack never mounts
 * the dusk player over a different painting). The server only starts
 * calling resolveScene() once the registry holds a second pack
 * (heroPacksCanVary, app/server/hero-scene.server.ts).
 *
 * Tablet and mobile keep the v3.2 collages whatever the pack (still.ts).
 * See docs/hero-player.md "Time of day".
 */
import { parseScenePattern } from "./scene-id";
import { STILL_ALTS, STILL_SOURCES, type StillSource } from "./still";
import type { Activity, Base, Spot, TimeOfDay, Weather } from "./vocab";

/** Hero motion sets the player can play. Only the dusk set exists. */
export type HeroMotionId = "dusk";

export interface HeroPack {
  /** Stable id; the only thing the server sends the client. */
  id: string;
  /** The resolved scenes this pack paints (the version suffix is ignored). */
  serves: {
    base: Base;
    spot: Spot;
    activity: Activity;
    time: TimeOfDay;
    /** "*" = any weather. */
    weather: Weather | "*";
  };
  /** Laptop composition (1440x900, STILL_SOURCES laptop geometry). */
  laptop: {
    /** Small to large; the last one is also the <img src>. */
    srcSet: StillSource["srcSet"];
    /** Text alternative of this painting. */
    alt: string;
  };
  /** Motion painted for this still, or null: still only (no player, no pause UI). */
  motion: HeroMotionId | null;
  /** Lock record(s) the files come from (audit). */
  lock: string;
}

const LAPTOP = STILL_SOURCES.find((s) => s.breakpoint === "laptop")!;

/** Today's hero: the V12 dusk room with the polished painted character. */
const DUSK = {
  id: "desk-coding-dusk-clear",
  serves: {
    base: "home-office",
    spot: "desk",
    activity: "coding",
    time: "dusk",
    weather: "clear",
  },
  laptop: { srcSet: LAPTOP.srcSet, alt: STILL_ALTS.laptop },
  motion: "dusk",
  lock: "LOCK_ROOM_M2_V12 + LOCK_PAINTED_CHAR_STILL_POLISH_V5",
} as const satisfies HeroPack;

/** A pack without its own motion: still only (no player, no pause UI). */
export type StillOnlyHeroPack = HeroPack & { motion: null };

/**
 * Review N4: the dusk player may only ever play over the dusk still. The
 * type admits `motion: "dusk"` only on the first entry, DUSK itself; every
 * other entry must be still-only until it has its own motion set (a new
 * HeroMotionId plus a player change). validateHeroRegistry() checks the
 * same at runtime in the tests.
 */
export type HeroPackRegistry = readonly [typeof DUSK, ...StillOnlyHeroPack[]];

/*
 * The registry. Add a pack here (one entry) when its art is LOCKED, e.g.:
 *   {
 *     id: "desk-coding-morning-clear",
 *     serves: { base: "home-office", spot: "desk", activity: "coding",
 *               time: "morning", weather: "*" },
 *     laptop: {
 *       srcSet: [
 *         { src: "/scene/home-office.desk.coding.morning.clear/laptop-960.webp", width: 960 },
 *         { src: "/scene/home-office.desk.coding.morning.clear/laptop-1440.webp", width: 1440 },
 *       ],
 *       alt: "Painted scene in the morning: ...",
 *     },
 *     motion: null,
 *     lock: "LOCK_PAINTED_CHAR_STILL_MORNING_V1",
 *   },
 * First match wins, so list specific weathers before "*".
 */
export const HERO_PACKS: HeroPackRegistry = [DUSK];

/**
 * Registry invariants (review N4), as a list of problems (empty = valid):
 * unique ids; the fallback is the first entry; `motion: "dusk"` only on a
 * pack whose laptop still IS the dusk still; every srcSet is /scene/...webp,
 * ascending widths, with a 960 px still and ending at the 1440 px
 * composition (review2 N2); a non-empty alt.
 * Pure, used by the tests (not shipped: nothing in the app imports it).
 */
export function validateHeroRegistry(
  registry: readonly HeroPack[],
  fallback: HeroPack = FALLBACK_HERO_PACK,
): string[] {
  const errors: string[] = [];
  const ids = registry.map((p) => p.id);
  if (new Set(ids).size !== ids.length) errors.push("duplicate pack ids");
  if (registry[0] !== fallback) errors.push("the fallback must be entry 0");
  const duskStill = JSON.stringify(DUSK.laptop.srcSet);
  for (const p of registry) {
    if (p.motion === "dusk" && JSON.stringify(p.laptop.srcSet) !== duskStill)
      errors.push(`${p.id}: motion "dusk" over a non-dusk still`);
    const ws = p.laptop.srcSet.map((s) => s.width);
    if (!ws.length || ws.at(-1) !== LAPTOP.width)
      errors.push(`${p.id}: srcSet must end at ${LAPTOP.width} px`);
    if (!ws.includes(960)) errors.push(`${p.id}: srcSet needs a 960 px still`);
    if (ws.some((w, i) => i > 0 && w <= ws[i - 1]))
      errors.push(`${p.id}: srcSet widths must ascend`);
    for (const { src } of p.laptop.srcSet)
      if (!/^\/scene\/[\w.-]+\/[\w.-]+\.webp$/.test(src))
        errors.push(`${p.id}: ${src} is not a /scene/<dir>/<file>.webp still`);
    if (!p.laptop.alt.trim()) errors.push(`${p.id}: empty alt`);
  }
  return errors;
}

/** Shown whenever no pack paints the resolved scene. */
export const FALLBACK_HERO_PACK: HeroPack = DUSK;

/** True once there is more than one pack, i.e. the phase can change the hero. */
export const heroPacksCanVary = (registry: readonly HeroPack[] = HERO_PACKS) =>
  registry.some((p) => p.id !== FALLBACK_HERO_PACK.id);

/**
 * The pack for a resolved scene ID: same base, spot, activity and time,
 * and the same weather (or a "*" pack). Anything else, including an
 * unparseable ID, gets the dusk fallback. No spot/activity substitution:
 * an empty-calendar noon (kitchen) or night (couch) stays on dusk even if
 * a desk pack for that phase exists (docs/hero-player.md, "Time of day").
 */
export function pickHeroPack(
  sceneId: string | null | undefined,
  registry: readonly HeroPack[] = HERO_PACKS,
  fallback: HeroPack = FALLBACK_HERO_PACK,
): HeroPack {
  const p = parseScenePattern(sceneId);
  if (!p || p.time === "*" || p.weather === "*") return fallback;
  return (
    registry.find(
      ({ serves: s }) =>
        s.base === p.base &&
        s.spot === p.spot &&
        s.activity === p.activity &&
        s.time === p.time &&
        (s.weather === "*" || s.weather === p.weather),
    ) ?? fallback
  );
}

/** Client side: the pack for an id from the server; unknown -> fallback. */
export const heroPackById = (
  id: string | null | undefined,
  registry: readonly HeroPack[] = HERO_PACKS,
  fallback: HeroPack = FALLBACK_HERO_PACK,
): HeroPack => registry.find((p) => p.id === id) ?? fallback;
