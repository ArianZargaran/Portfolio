/**
 * Typed registry of the hero character's clips.
 *
 * The base loop (typing, LOCK_PAINTED_CHAR_TYPING_LOOP_V5_2, the B1 v5_2
 * home-pose loop) always runs on the shared clock. An action is a one-shot
 * that is spliced into it: action frame `i` stands in for base frame
 * `(spliceOffset + i) mod base.frames`. Near its ends an action is (within a
 * few levels) identical to the base loop, so the player may cut in anywhere
 * in `enterWindow` and back out anywhere in `exitWindow` without a visible
 * pop.
 *
 * Design A (PLAN v3.3 §2-3): every clip is a baked opaque crop that is clean
 * only at its own entry (the screen differs between joins: the v5_2 lock
 * review measured the full composite at f0-f144 vs f180 at up to 103 levels,
 * all of it screen + spill; the character layer is 0), so each entry k is its
 * own ActionDef with id `<family>.k<k>` and its own file
 * (`media/<family>.k<k>.<codec>.mp4`), and the player may cut it in ONLY at
 * `entry` (reactions.ts `joinableKs`, join-safety tests in reactions.test.ts).
 *
 * Installed: the typing loop and the E2 nod v4 (`nod.k180`) (Ari's lock
 * t1003s5480, option (a) via Atlas), and the S1a glance-up, one baked clip
 * per join `s1a.k0` .. `s1a.k180` (Ari's lock t1014s5523, "Lock just the
 * glance-up for poster hover", LOCK_PAINTED_CHAR_ACTION_S1A_GLANCE_UP_V2),
 * and the T6 speaker groove v3, one baked clip per join `t6.k0` .. `t6.k180`
 * (Ari's lock t1029s5606, "Lock the speaker groove v3",
 * LOCK_PAINTED_CHAR_ACTION_T6_SPEAKER_GROOVE_V3, headphones hover/focus).
 * The S1b strong bounce v3 (`s1b.k0` .. `s1b.k180`, 36 frames,
 * LOCK_PAINTED_CHAR_ACTION_S1B_BOUNCE_STRONG_V3) and the T2 doze v3
 * (`t2.k0` .. `t2.k180`, 72 frames, LOCK_PAINTED_CHAR_ACTION_T2_DOZE_V3) are
 * locked "as they are" (Ari t1066s5979, locks_now34) and installed from the
 * locks' own encodes: S1b plays in rotation cycle 2 (schedule.ts), T2 is the
 * 45 s `doze` reaction (reactions.ts, triggers.ts). S5 phone reach v1 was
 * rejected by Ari (t1067u "Very very wrong") and dropped. The S5 phone check
 * (`s5.k0` .. `s5.k180`, 48 frames at the wide crop `rect` from
 * hero-rects.json, x144 y272 640x448, LOCK_PAINTED_CHAR_ACTION_S5_PHONE_CHECK_V45_OPTION_C)
 * is locked "Option C is locked" (Ari t1109u, locks_now35) and installed from
 * the lock's own encodes: the phone hotspot plays it, on unless
 * FEATURE_HERO_S5_PHONE is switched off (0/false/off/no). Bounce
 * v2 (inside the v5_2 lock record) is locked as an asset only and does not
 * ship.
 *
 * To add an action: render and prove it with scripts/hero/variants.py, copy
 * the passing encodes into media/, record them in hero-media.build.json and
 * CLIP_BYTES, and add its entries below.
 */

import {
  BASE_LOOP,
  clipSources,
  type BaseLoopDef,
  type Clip,
  type ClipSource,
} from "./base-loop";
import { TYPING_BYTES } from "./caps";
import { FAMILY_RECTS, HERO_RECT, type HeroRect } from "./media";
import { packUrl, type PhaseMedia } from "./phase-media";

export type { BaseLoopDef, Clip, ClipSource, MediaType } from "./base-loop";
export { BASE_LOOP } from "./base-loop";

/** The join points the per-entry variants exist for (join-config.ts). */
export const ENTRY_JOINS = [0, 36, 72, 108, 144, 180] as const;
export type EntryJoin = (typeof ENTRY_JOINS)[number];

/**
 * Action families: one per piece of art, one clip per entry within it.
 * Installed: the nod, S1a, T6, S1b, T2 and S5 (all locked). `s5` (phone
 * check, Option C v45) bakes at its own wide crop (hero-rects.json).
 */
export type ActionFamily = "nod" | "s1a" | "t6" | "s1b" | "t2" | "s5";
export type ActionId =
  | "nod.k180"
  | `s1a.k${EntryJoin}`
  | `t6.k${EntryJoin}`
  | `s1b.k${EntryJoin}`
  | `t2.k${EntryJoin}`
  | `s5.k${EntryJoin}`;

export interface ActionDef {
  id: ActionId;
  family: ActionFamily;
  /** Base frame the clip is baked for (its only clean entry). */
  entry: EntryJoin;
  label: string;
  /** Length of the action in frames (the render). */
  frames: number;
  fps: number;
  /** Action frame i maps to base frame (spliceOffset + i) mod base.frames. */
  spliceOffset: number;
  /** Inclusive action-frame range where the action equals the base loop at its start. */
  enterWindow: [number, number];
  /** Inclusive action-frame range where the action equals the base loop at its end. */
  exitWindow: [number, number];
  clip: Clip;
  /**
   * The crop the clip is baked at, in composition px. Absent = HERO_RECT (all
   * installed clips); set from hero-rects.json for a family with its own
   * wider crop. The player gives each distinct crop its own layer.
   */
  rect?: HeroRect;
  /** Art record the frames come from (for traceability). */
  lock: string;
}

/* Imported, not served from public/: Vite content-hashes each file into
   build/client/assets/<name>-<hash>.mp4, which is cached immutably (1 year)
   by react-router-serve and by the /assets/* header in vercel.json. Build
   metadata (sources, encoder settings, hashes) lives in
   scripts/hero/hero-media.build.json, which is never served. */
const MEDIA = import.meta.glob<string>(["./media/*.mp4", "!./media/typing.*"], {
  eager: true,
  import: "default",
});
const urlOf = (file: string): string => {
  const url = MEDIA[`./media/${file}`];
  if (!url) throw new Error(`hero media missing: ${file}`);
  return url;
};

/* File sizes, so the per-visit budget can be checked before a fetch
   (media-files.test.ts keeps them equal to hero-media.build.json). */
export const CLIP_BYTES: Record<
  "typing" | ActionId,
  { av1: number; h264: number }
> = {
  typing: TYPING_BYTES,
  "nod.k180": { av1: 115_975, h264: 147_578 },
  "s1a.k0": { av1: 88_436, h264: 117_692 },
  "s1a.k36": { av1: 89_515, h264: 119_543 },
  "s1a.k72": { av1: 90_003, h264: 117_895 },
  "s1a.k108": { av1: 89_135, h264: 117_884 },
  "s1a.k144": { av1: 89_636, h264: 117_960 },
  "s1a.k180": { av1: 90_507, h264: 117_129 },
  "t6.k0": { av1: 92_261, h264: 124_967 },
  "t6.k36": { av1: 92_241, h264: 126_461 },
  "t6.k72": { av1: 93_644, h264: 125_979 },
  "t6.k108": { av1: 92_401, h264: 126_160 },
  "t6.k144": { av1: 92_761, h264: 125_867 },
  "t6.k180": { av1: 93_327, h264: 125_541 },
  "s1b.k0": { av1: 84_055, h264: 105_789 },
  "s1b.k36": { av1: 84_570, h264: 107_407 },
  "s1b.k72": { av1: 85_518, h264: 107_069 },
  "s1b.k108": { av1: 83_968, h264: 107_044 },
  "s1b.k144": { av1: 85_009, h264: 106_419 },
  "s1b.k180": { av1: 85_541, h264: 105_763 },
  "t2.k0": { av1: 116_403, h264: 149_294 },
  "t2.k36": { av1: 112_743, h264: 149_019 },
  "t2.k72": { av1: 113_697, h264: 149_717 },
  "t2.k108": { av1: 112_399, h264: 149_624 },
  "t2.k144": { av1: 113_786, h264: 150_736 },
  "t2.k180": { av1: 113_337, h264: 148_200 },
  "s5.k0": { av1: 116_864, h264: 128_904 },
  "s5.k36": { av1: 115_003, h264: 127_355 },
  "s5.k72": { av1: 114_686, h264: 127_852 },
  "s5.k108": { av1: 114_079, h264: 129_496 },
  "s5.k144": { av1: 109_522, h264: 129_006 },
  "s5.k180": { av1: 115_064, h264: 127_543 },
};

const sources = (
  name: Exclude<keyof typeof CLIP_BYTES, "typing">,
): ClipSource[] =>
  clipSources(
    urlOf(`${name}.av1.mp4`),
    urlOf(`${name}.h264.mp4`),
    CLIP_BYTES[name],
  );

/* Lock records the installed clips come from (Ari, cards t1003s5480,
   t1014s5523, t1029s5606, t1043s5696 (T6 rename), t1066s5979 and t1109u (S5);
   verified against portfolio-brain tools/locks_now29.sha .. locks_now35.sha by
   scripts/hero/verify_locks.py, see docs/hero-player.md).
   THE single source of truth for these ids and shas: join-config.ts derives
   V5_2_LOCK_RECORD / V5_2_LOCK_SHA256 from LOCK_RECORDS.typing, and
   media-files.test.ts checks hero-media.build.json's `locks` block against it. */
export const LOCK_RECORDS = {
  typing: {
    record: "LOCK_PAINTED_CHAR_TYPING_LOOP_V5_2",
    sha256: "14563ba506716c358c08cec7e81799844084833088ac7e0fd1c2a5f085b5b712",
  },
  nod: {
    record: "LOCK_PAINTED_CHAR_ACTION_E2_NOD_V4",
    sha256: "08dcd66c76b505ae386532870beabbae7ace72b27c576a88cf7e53a5375727dc",
  },
  s1a: {
    record: "LOCK_PAINTED_CHAR_ACTION_S1A_GLANCE_UP_V2",
    sha256: "6de9b1acea9264c7f62a4c5d46f72c00bd2af177b9b646b0a9a151b185538027",
  },
  t6: {
    record: "LOCK_PAINTED_CHAR_ACTION_T6_HEADPHONES_GROOVE_V3",
    sha256: "2b9fe39264043bca3f975c652118f7b1f28d3090c4b33de0ac780774e0d30e69",
  },
  s1b: {
    record: "LOCK_PAINTED_CHAR_ACTION_S1B_BOUNCE_STRONG_V3",
    sha256: "428bbb13f3c3fba7966d6ec3b1ddd66e4b5f07a041677752fd5fdbe874366c4c",
  },
  t2: {
    record: "LOCK_PAINTED_CHAR_ACTION_T2_DOZE_V3",
    sha256: "cdf726291029a828d4470762d6a32794ab4dbb469a0f5905ef077a776780a319",
  },
  s5: {
    record: "LOCK_PAINTED_CHAR_ACTION_S5_PHONE_CHECK_V45_OPTION_C",
    sha256: "d6a29a926201560434b68bf46cddf3098447766c5f75f851df53261e3c216896",
  },
} as const;

const lockString = (l: { record: string; sha256: string }) =>
  `${l.record} (sha256 ${l.sha256})`;

/**
 * A per-entry variant: `frames` frames (36 by default), clip frame i over
 * base frame k + i, returning on the join k + frames. Windows measured against the v5_2 loop with
 * the splice-proof rule (p99.9 <= 4, 0 px > 8): the first `enterFrames`
 * frames equal the loop at the start (all of them on the entry join k or
 * the frames right after it, so the ONLY join it cuts in on is k itself),
 * and the last `exitFrames` frames at the end. S1a: 1 / 4
 * ($HERO_REPORT/pipeline/m9b-dryrun-v5_2/identity_windows.json); T6: 2 / 3
 * (docs/hero-player.md, measured on the locked v3 frames).
 */
type VariantFamily = Exclude<ActionFamily, "nod">;
const variant = (
  family: VariantFamily,
  k: EntryJoin,
  label: string,
  exitFrames: number,
  lock: string,
  enterFrames: number,
  frames: number,
): ActionDef => {
  const id = `${family}.k${k}` as ActionId;
  return {
    id,
    family,
    entry: k,
    label: `${label} (entry f${k})`,
    frames,
    fps: 12,
    spliceOffset: k,
    enterWindow: [0, enterFrames - 1],
    exitWindow: [frames - exitFrames, frames - 1],
    clip: { sources: sources(id), firstFrame: 0, frames },
    ...(FAMILY_RECTS[family] ? { rect: FAMILY_RECTS[family] } : {}),
    lock,
  };
};

const entries = (
  family: VariantFamily,
  label: string,
  exitFrames: number,
  lock: string,
  enterFrames = 1,
  frames = 36,
): Record<string, ActionDef> =>
  Object.fromEntries(
    ENTRY_JOINS.map((k) => {
      const a = variant(
        family,
        k,
        label,
        exitFrames,
        lock,
        enterFrames,
        frames,
      );
      return [a.id, a];
    }),
  );

export const ACTIONS = {
  /* E2 nod v4: the locked E2 v3 head on the v5_2 hands. The clip is the
     home-pose sub-clip i60-131: i60 is the home pose (lands on f180), i131 is
     loop f35, back on the f36 join. Its spill on the character is lit by
     f180's screen, so it is clean only when entered at f180 (nod v4 README,
     REVIEW t995 B1 §2). Encoded at AV1 crf 32 / H.264 crf 21 to fit the cap. */
  "nod.k180": {
    id: "nod.k180",
    family: "nod",
    entry: 180,
    label: "Music nod (E2 v4)",
    frames: 168,
    fps: 12,
    spliceOffset: 120,
    enterWindow: [0, 61],
    exitWindow: [109, 167],
    clip: { sources: sources("nod.k180"), firstFrame: 60, frames: 72 },
    lock: lockString(LOCK_RECORDS.nod),
  },
  /* S1a glance-up v2 (queen-poster hover/focus, reactions.ts "glance-up"):
     one baked opaque crop per join, screen included. Each is clean ONLY at
     its own entry (lock review locks_now29 §3 note B: at a foreign entry
     the crop differs by 69-15,688 px > 8 on the screen and spill), so it may
     cut in only at f`entry` (validateAction, joinableKs, step, and the
     occurrenceState / decide guards in schedule.ts). */
  ...entries("s1a", "Glance up (S1a v2)", 4, lockString(LOCK_RECORDS.s1a)),
  /* T6 speaker groove v3 (headphones hover/focus, reactions.ts "speaker"):
     one baked opaque crop per join, screen included (H000 also carries the
     Harvey-to-code screen fade). Clean ONLY at its own entry (lock review
     locks_now30 §3: 69-15,688 px > 8 at a foreign entry), returning to the
     loop at f(k+36). i0-i1 equal the loop at fk/fk+1 and i33-i35 equal it
     at f(k+33)-f(k+35), so enter [0,1], exit [33,35]. */
  ...entries("t6", "Speaker groove (T6 v3)", 3, lockString(LOCK_RECORDS.t6), 2),
  /* S1b strong bounce v3 (rotation cycle 2, schedule.ts): 36-frame baked
     crops, locked by Ari t1066s5979 as they are. The period is 35/3 frames
     (the first 12-per-pulse build failed the proof, see the lock record).
     Windows measured on the lock's frames with the splice-proof rule at all
     six entries: enter 1 (i0), exit 1 (i35). */
  ...entries("s1b", "Strong bounce (S1b v3)", 1, lockString(LOCK_RECORDS.s1b)),
  /* T2 doze v3 (the 45 s `doze` reaction, oncePerVisit): 72-frame baked
     crops, returns on the join k + 72. Measured: enter 1 (i0), exit 6
     (i66-i71, byte-exact to the loop). Shipped at AV1 crf 32 / H.264 crf 21. */
  ...entries("t2", "Doze (T2 v3)", 6, lockString(LOCK_RECORDS.t2), 1, 72),
  /* S5 phone check v45 = Option C (the phone hotspot, reactions.ts "phone"):
     48-frame baked opaque crops at the wide S5 crop (x144 y272 640x448,
     hero-rects.json -> `rect`), locked by Ari t1109u ("Option C is locked").
     Clean only at its own entry; returns on the join k + 48. Windows measured
     on the lock's frames with the splice-proof rule (p99.9 <= 4, 0 px > 8
     vs the loop frame (k+i) mod 216 in the crop) at all six entries: enter 5
     (i0-i4), exit 4 (i44-i47). Shipped AV1 109,522-116,864 B and H.264
     127,355-129,496 B (the lock's own encodes, crf 32-33 / 25.75-26). */
  ...entries(
    "s5",
    "Phone check (S5 v45, Option C)",
    4,
    lockString(LOCK_RECORDS.s5),
    5,
    48,
  ),
} as Record<ActionId, ActionDef>;

const phaseActions = new WeakMap<
  NonNullable<PhaseMedia["pack"]>,
  Record<ActionId, ActionDef>
>();

/**
 * The registry of a time-of-day phase (phase-media.ts): every entry of
 * ACTIONS (same id, entry join, frames, windows, crop, lock) with the
 * phase's own files and byte sizes in its clip. Dusk is ACTIONS itself.
 * Memoized per pack, so a clip keeps one identity for the visit (the byte
 * budget counts clips by identity).
 */
export function actionsFor(media: PhaseMedia): Record<ActionId, ActionDef> {
  const pack = media.pack;
  if (!pack) return ACTIONS;
  let made = phaseActions.get(pack);
  if (!made) {
    made = Object.fromEntries(
      Object.values(ACTIONS).map((a) => [
        a.id,
        {
          ...a,
          clip: {
            ...a.clip,
            sources: clipSources(
              packUrl(pack, a.id + ".av1.mp4"),
              packUrl(pack, a.id + ".h264.mp4"),
              pack.bytes[a.id],
            ),
          },
        },
      ]),
    ) as Record<ActionId, ActionDef>;
    phaseActions.set(pack, made);
  }
  return made;
}

/** The nod (E2 egg, optional rotation slot). */
export const NOD = ACTIONS["nod.k180"];

/** The crop an action is baked at (HERO_RECT unless its family has its own). */
export const rectOf = (a: ActionDef): HeroRect => a.rect ?? HERO_RECT;

/** Per-entry variants of one family, keyed by their entry join. */
export const familyVariants = (
  family: ActionFamily,
): Partial<Record<EntryJoin, ActionDef>> =>
  Object.fromEntries(
    Object.values(ACTIONS)
      .filter((a) => a.family === family)
      .map((a) => [a.entry, a]),
  );

/** Frames where the cut may actually happen: splice window ∩ encoded clip. */
export function cutWindows(a: ActionDef): {
  enter: [number, number];
  exit: [number, number];
} {
  const clipEnd = a.clip.firstFrame + a.clip.frames - 1;
  return {
    enter: [
      Math.max(a.enterWindow[0], a.clip.firstFrame),
      Math.min(a.enterWindow[1], clipEnd),
    ],
    exit: [
      Math.max(a.exitWindow[0], a.clip.firstFrame),
      Math.min(a.exitWindow[1], clipEnd),
    ],
  };
}

/** Static checks every registry entry must pass (run in tests). */
export function validateAction(
  a: ActionDef,
  base: BaseLoopDef = BASE_LOOP,
): string[] {
  const errs: string[] = [];
  const { enter, exit } = cutWindows(a);
  if (a.fps !== base.fps)
    errs.push(`${a.id}: fps ${a.fps} != base ${base.fps}`);
  if (a.spliceOffset < 0 || a.spliceOffset >= base.frames)
    errs.push(`${a.id}: spliceOffset out of range`);
  if (enter[0] > enter[1])
    errs.push(`${a.id}: clip does not cover the enter window`);
  if (exit[0] > exit[1])
    errs.push(`${a.id}: clip does not cover the exit window`);
  if (a.enterWindow[1] >= a.exitWindow[0])
    errs.push(`${a.id}: enter window overlaps exit window`);
  if (a.exitWindow[1] >= a.frames)
    errs.push(`${a.id}: exit window past the end`);
  if (a.clip.firstFrame + a.clip.frames > a.frames)
    errs.push(`${a.id}: clip longer than the action`);
  // Join safety (design A, lock review locks_now28 §4): the clip must come up
  // on its own entry join, and no frame it may cut in on may sit on another
  // join, where the baked screen differs from the loop's.
  const mod = (n: number) => ((n % base.frames) + base.frames) % base.frames;
  if (mod(a.spliceOffset + a.clip.firstFrame) !== a.entry)
    errs.push(`${a.id}: clip does not start on its entry join f${a.entry}`);
  for (let i = enter[0]; i <= enter[1]; i++) {
    const k = mod(a.spliceOffset + i);
    if (k !== a.entry && (ENTRY_JOINS as readonly number[]).includes(k))
      errs.push(`${a.id}: enter window reaches the foreign join f${k}`);
  }
  return errs;
}
