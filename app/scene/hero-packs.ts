/**
 * Hero character packs (Ari card t1046s5717): which painted laptop still,
 * and which hero motion, shows for the scene resolveScene() picked.
 *
 * A pack is one painted character in the V12 room at one phase/weather:
 * the 1440x900 laptop still (srcSet + its text alternative) and, when it
 * has been animated, the hero motion painted for that still. Seven packs
 * ship (Ari cards t1051s5818 / t1051s5828): the dusk/clear pack
 * (LOCK_PAINTED_CHAR_STILL_POLISH_V5 + the V5.1/5.2 typing loops and the
 * S1a/T6/E2 clips), and one home-office desk/coding pack per other phase,
 * dawn, morning, noon, afternoon, golden-hour and night (weather "*"). The
 * six now play their own motion (v4 render, Ari t1121u): the typing loop
 * and every reaction (nod, S1a, S1b, T2, T6, S5) baked over that phase's
 * still, from the pack under app/scene/hero/media/<phase>/. Because the
 * registry holds more than one pack, the server resolves the scene for every
 * document (heroPacksCanVary, app/server/hero-scene.server.ts) and the hero
 * shows the phase's desk pack (HERO_DESK_FALLBACK below), still and motion
 * together.
 *
 * A new pack = its still files under public/scene/<dir>/ plus ONE entry in
 * HERO_PACKS below (with `motion: null` until it has its own clips: a
 * still-only pack never mounts another phase's player over a different
 * painting).
 *
 * Tablet and mobile keep the v3.2 collages whatever the pack (still.ts).
 * See docs/hero-player.md "Time of day".
 */
import { parseScenePattern } from "./scene-id";
import {
  STILL_ALTS,
  STILL_SOURCES,
  v12LaptopAlt,
  type StillSource,
} from "./still";
import type { Activity, Base, Spot, TimeOfDay, Weather } from "./vocab";

/**
 * Hero motion sets the player can play: one per time-of-day phase (the clip
 * pack of that phase, scene/hero/phase-media.ts). A pack's motion is always
 * its own phase's.
 */
export type HeroMotionId = TimeOfDay;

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

/** The dusk hero (and the fallback): the V12 dusk room with the polished painted character and its motion. */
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

/**
 * Review N4: a phase's player may only ever play over that phase's own
 * still. The first entry is DUSK itself (the fallback); every other entry's
 * motion is its own phase or null (still only, until its clips exist).
 * validateHeroRegistry() checks the same at runtime in the tests.
 */
export type HeroPackRegistry = readonly [typeof DUSK, ...HeroPack[]];

/**
 * A home-office desk/coding pack for one non-dusk phase (any weather):
 * files in public/scene/home-office.desk.coding.<time>.clear/ (the v4
 * stills, from poster_<phase>_typing_f036_v4.png, 1440x900 and 960x600
 * WebP q86; hero-packs-guard.test.ts pins the sha256) and that phase's motion.
 */
const deskPack = (
  time: Exclude<TimeOfDay, "dusk">,
  lock: string,
  alt: string,
): HeroPack => {
  const dir = `/scene/home-office.desk.coding.${time}.clear`;
  return {
    id: `desk-coding-${time}-any`,
    serves: {
      base: "home-office",
      spot: "desk",
      activity: "coding",
      time,
      weather: "*",
    },
    laptop: {
      srcSet: [
        { src: `${dir}/laptop-960.webp`, width: 960 },
        { src: `${dir}/laptop-1440.webp`, width: 1440 },
      ],
      alt,
    },
    motion: time,
    lock: `LOCK_PAINTED_CHAR_TOD_${lock}_STILL (+ LOCK_ROOM_M2_V12)`,
  };
};

const TREES = "a window onto trees in";

/*
 * The registry, dusk first (the fallback), then day order. Add a pack here
 * (one entry) when its art is LOCKED. First match wins, so list specific
 * weathers before "*".
 */
export const HERO_PACKS: HeroPackRegistry = [
  DUSK,
  deskPack(
    "dawn",
    "DAWN",
    v12LaptopAlt("at dawn", `${TREES} soft lilac first light`),
  ),
  deskPack(
    "morning",
    "MORNING",
    v12LaptopAlt("in the morning", `${TREES} bright morning light`, "a"),
  ),
  deskPack(
    "noon",
    "MIDDAY",
    v12LaptopAlt("at noon", `${TREES} clear midday light`, "a"),
  ),
  deskPack(
    "afternoon",
    "AFTERNOON",
    v12LaptopAlt("in the afternoon", `${TREES} warm afternoon light`, "a"),
  ),
  deskPack(
    "golden-hour",
    "GOLDEN_HOUR",
    v12LaptopAlt("at golden hour", `${TREES} warm, low light`, "a"),
  ),
  deskPack(
    "night",
    "NIGHT",
    v12LaptopAlt("at night", "a dark window onto trees under a starry sky"),
  ),
];

/**
 * Registry invariants (review N4), as a list of problems (empty = valid):
 * unique ids; the fallback is the first entry; a pack's motion is its own
 * phase (serves.time) or null, and `motion: "dusk"` only on a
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
    if (p.motion !== null && p.motion !== "dusk" && p.motion !== p.serves.time)
      errors.push(
        `${p.id}: motion "${p.motion}" over a ${p.serves.time} still`,
      );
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
 * Hero fallback policy (Ari card t1049s5736, desk-fallback option B,
 * /workspace/review-tod/PROPOSAL-desk-fallback.md). When no pack paints the
 * resolved scene, the hero shows the home-office desk pack of the SAME phase
 * (the scene ID's time, weather matched as usual: equal or a "*" pack)
 * before falling back to dusk:
 *
 *   exact pack -> same-phase desk pack -> FALLBACK_HERO_PACK (dusk)
 *
 * It applies to empty-calendar defaults and to calendar events alike, for
 * any scene without art (Ari: every time of day should always have its own
 * desk version, t1048u). Hero only: resolveScene() and /api/scene-state
 * keep reporting the real scene. To change the policy, edit this one
 * constant (another desk spot/activity, or `null` = exact pack, then dusk).
 * docs/hero-player.md "Time of day" has the per-phase table.
 */
export const HERO_DESK_FALLBACK: HeroDeskFallback | null = {
  base: "home-office",
  spot: "desk",
  activity: "coding",
};

/** The scene (minus time and weather) whose same-phase pack stands in. */
export interface HeroDeskFallback {
  base: Base;
  spot: Spot;
  activity: Activity;
}

/**
 * The pack for a resolved scene ID. First the pack that paints it: same
 * base, spot, activity and time, and the same weather (or a "*" pack).
 * Then, per HERO_DESK_FALLBACK, the desk pack for the scene's phase and
 * weather. Anything else, including an unparseable or wildcard ID, gets
 * the dusk fallback. First match wins at each step.
 */
export function pickHeroPack(
  sceneId: string | null | undefined,
  registry: readonly HeroPack[] = HERO_PACKS,
  fallback: HeroPack = FALLBACK_HERO_PACK,
  deskFallback: HeroDeskFallback | null = HERO_DESK_FALLBACK,
): HeroPack {
  const p = parseScenePattern(sceneId);
  if (!p || p.time === "*" || p.weather === "*") return fallback;
  const paints = (
    s: HeroPack["serves"],
    { base, spot, activity }: { base: Base; spot: Spot; activity: Activity },
  ) =>
    s.base === base &&
    s.spot === spot &&
    s.activity === activity &&
    s.time === p.time &&
    (s.weather === "*" || s.weather === p.weather);
  return (
    registry.find(({ serves }) => paints(serves, p)) ??
    (deskFallback &&
      registry.find(({ serves }) => paints(serves, deskFallback))) ??
    fallback
  );
}

/** Client side: the pack for an id from the server; unknown -> fallback. */
export const heroPackById = (
  id: string | null | undefined,
  registry: readonly HeroPack[] = HERO_PACKS,
  fallback: HeroPack = FALLBACK_HERO_PACK,
): HeroPack => registry.find((p) => p.id === id) ?? fallback;
