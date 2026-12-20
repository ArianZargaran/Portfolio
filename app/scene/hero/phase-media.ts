/**
 * Per-phase hero clip packs (v4 render, Ari t1121u): which files the player
 * plays for the visit's time of day.
 *
 * The seven phases share one registry (actions.ts: same clip names, crops,
 * frame counts, joins and windows); only the files and their byte sizes
 * differ. Dusk is the locked set that ships in the player chunks (base-loop.ts
 * and actions.ts import its files). Every other phase is its own lazy chunk
 * (phase-media/<phase>.ts: the 64 file URLs and sizes), loaded ONLY when that
 * phase is the hero of the visit and motion is allowed, so a visit fetches
 * the clips of exactly one phase (the per-visit byte budget is per phase
 * pack) and never preloads the other six.
 *
 * Importing this file pulls the dusk loop URL (base-loop.ts): it belongs to
 * the player chunk, never to the first-paint path (hero-mount.tsx imports it
 * with import()).
 */
import type { HeroMotionId } from "../hero-packs";

import { BASE_LOOP, clipSources, type BaseLoopDef } from "./base-loop";
import type { Codec } from "./caps";

/** One non-dusk phase's pack: file URLs (by relative path) and byte sizes by clip id ("typing", "s1b.k36", ...). */
export interface PhasePack {
  urls: Record<string, string>;
  bytes: Record<string, Record<Codec, number>>;
}

/** What the player plays: the base loop of the phase, and its pack (none for dusk: the registry's own clips). */
export interface PhaseMedia {
  id: HeroMotionId;
  base: BaseLoopDef;
  pack?: PhasePack;
}

export const DUSK_MEDIA: PhaseMedia = { id: "dusk", base: BASE_LOOP };

const PACKS: Record<
  Exclude<HeroMotionId, "dusk">,
  () => Promise<{ default: PhasePack }>
> = {
  dawn: () => import("./phase-media/dawn"),
  morning: () => import("./phase-media/morning"),
  noon: () => import("./phase-media/noon"),
  afternoon: () => import("./phase-media/afternoon"),
  "golden-hour": () => import("./phase-media/golden-hour"),
  night: () => import("./phase-media/night"),
};

/** URL of one file of a pack (the glob keys are relative paths). */
export function packUrl(pack: PhasePack, file: string): string {
  const key = Object.keys(pack.urls).find((k) => k.endsWith(`/${file}`));
  if (!key) throw new Error(`hero media missing: ${file}`);
  return pack.urls[key];
}

/** The base loop of a phase pack: the dusk loop's frames and clock, the phase's files. */
export const baseLoopFor = (pack: PhasePack): BaseLoopDef => ({
  ...BASE_LOOP,
  clip: {
    ...BASE_LOOP.clip,
    sources: clipSources(
      packUrl(pack, "typing.av1.mp4"),
      packUrl(pack, "typing.h264.mp4"),
      pack.bytes.typing,
    ),
  },
});

const loaded = new Map<HeroMotionId, Promise<PhaseMedia>>();

/**
 * The media of a phase. Dusk resolves at once; any other phase loads its
 * own chunk (once per page load; a failed load is retried next time).
 */
export function loadPhaseMedia(id: HeroMotionId): Promise<PhaseMedia> {
  if (id === "dusk") return Promise.resolve(DUSK_MEDIA);
  let p = loaded.get(id);
  if (!p) {
    p = PACKS[id]().then(({ default: pack }) => ({
      id,
      base: baseLoopFor(pack),
      pack,
    }));
    loaded.set(id, p);
    p.catch(() => loaded.delete(id));
  }
  return p;
}
