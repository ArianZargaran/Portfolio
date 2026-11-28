/**
 * Which hero pack the server renders (Ari card t1046s5717). Server-only.
 *
 * SSR/hydration: the pack is resolved ONCE per document request, in the
 * root loader, and reaches the client only as the pack id inside the
 * loader data, so the server HTML and the hydrating client always render
 * the same still and nothing on the client reads the clock. A client-side
 * navigation keeps the pack of the first load (the root loader does not
 * revalidate on plain navigations); the next document load re-resolves.
 *
 * Dormant while the registry has only the dusk pack: resolveScene() could
 * not change what is shown, so it is not called at all (no calendar or
 * weather fetch, no latency, and the root loader data is unchanged). With
 * the six desk packs (t1051s5818 / t1051s5828) the registry varies, so
 * resolveScene() runs on every document request with a time budget; a slow
 * or failing backend falls back to the dusk pack, never a blank or late
 * page.
 *
 * Review S2-2 (latency on the LCP document request): the hero skips the
 * weather lookup while no pack other than the fallback depends on the
 * weather (every desk pack is weather "*"), so the hero waits on the
 * calendar only, not calendar + weather in sequence. A registry with a
 * weather-specific pack turns the lookup back on (heroNeedsWeather).
 * /api/scene-state is untouched and keeps real weather. The document is
 * not cached across phases: the only Cache-Control headers are /assets/*
 * (vercel.json, immutable hashed files) and /api/scene-state; the HTML
 * response sets none (app/entry.server.tsx).
 */
import {
  FALLBACK_HERO_PACK,
  HERO_PACKS,
  heroPacksCanVary,
  pickHeroPack,
  type HeroPack,
} from "~/scene/hero-packs";

import { sceneDepsFromEnv } from "./scene-config.server";
import {
  resolveScene,
  type SceneDeps,
  type SceneState,
} from "./scene-state.server";

/** Max time the document waits for the scene state before using dusk. */
export const HERO_RESOLVE_BUDGET_MS = 400;

export interface HeroSceneOptions {
  /** Injected clock (tests). Default: now. */
  now?: () => Date;
  /** Built lazily, only when the registry can vary. */
  deps?: () => SceneDeps;
  registry?: readonly HeroPack[];
  fallback?: HeroPack;
  resolve?: (now: Date, deps: SceneDeps) => Promise<SceneState>;
  budgetMs?: number;
  log?: (msg: string, err?: unknown) => void;
}

/**
 * Whether the weather can change which pack the hero shows: only if some
 * pack other than the fallback paints a specific weather. (The fallback is
 * shown when nothing else matches, so its own weather never needs a live
 * lookup.)
 */
export const heroNeedsWeather = (
  registry: readonly HeroPack[],
  fallback: HeroPack = FALLBACK_HERO_PACK,
) => registry.some((p) => p !== fallback && p.serves.weather !== "*");

/** The deps the hero resolves with: no weather lookup when it can't matter. */
const heroDeps = (
  deps: SceneDeps,
  registry: readonly HeroPack[],
  fallback: HeroPack,
): SceneDeps =>
  heroNeedsWeather(registry, fallback)
    ? deps
    : { ...deps, weather: async () => null };

/**
 * The pack id for this request, or undefined when only the fallback pack
 * exists (the client then renders the fallback, exactly as before).
 */
export async function resolveHeroPack({
  now = () => new Date(),
  deps = () => sceneDepsFromEnv(),
  registry = HERO_PACKS,
  fallback = FALLBACK_HERO_PACK,
  resolve = resolveScene,
  budgetMs = HERO_RESOLVE_BUDGET_MS,
  log = (m, err) => console.warn(`[hero-scene] ${m}`, err ?? ""),
}: HeroSceneOptions = {}): Promise<string | undefined> {
  if (!heroPacksCanVary(registry)) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((done) => {
    timer = setTimeout(() => done(null), budgetMs);
  });
  try {
    const state = await Promise.race([
      resolve(now(), heroDeps(deps(), registry, fallback)),
      timeout,
    ]);
    if (!state) {
      log(`scene state took > ${budgetMs} ms; showing ${fallback.id}`);
      return fallback.id;
    }
    return pickHeroPack(state.sceneId, registry, fallback).id;
  } catch (err) {
    log(`scene state failed; showing ${fallback.id}`, err);
    return fallback.id;
  } finally {
    clearTimeout(timer);
  }
}
