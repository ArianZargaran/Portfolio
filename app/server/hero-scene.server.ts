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
import { WEATHERS, type Weather } from "~/scene/vocab";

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
  /** Environment (tests). Default: process.env. */
  env?: Record<string, string | undefined>;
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

/** Max time the hero waits for the live weather, counted from the start of the
    resolve: it always leaves this much of the budget for the pack to answer. */
export const HERO_WEATHER_MARGIN_MS = 60;

/**
 * The deps the hero resolves with. Weather can't change which pack shows
 * (every desk pack is weather "*"), but it now feeds the cloudy/rain overlay
 * (hero-weather-overlay.tsx), so the lookup is kept, with two guards so it
 * never costs the LCP document more than before (review S2-2): it is cut off
 * HERO_WEATHER_MARGIN_MS before the hero budget ends (a late or failed answer
 * is clear weather, never a dusk fallback), and the lookup itself keeps
 * running into the 15-minute cache for the next visitor. A registry with a
 * weather-specific pack uses the plain, unbounded lookup as before.
 */
const heroDeps = (
  deps: SceneDeps,
  registry: readonly HeroPack[],
  fallback: HeroPack,
  budgetMs: number,
): SceneDeps => {
  if (heroNeedsWeather(registry, fallback)) return deps;
  const start = performance.now();
  return {
    ...deps,
    weather: async (loc) => {
      const left =
        budgetMs - HERO_WEATHER_MARGIN_MS - (performance.now() - start);
      const lookup = deps.weather(loc);
      if (left <= 0) {
        lookup.catch(() => undefined); // warm the cache, ignore the result
        return null;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const cut = new Promise<null>((done) => {
        timer = setTimeout(() => done(null), left);
      });
      try {
        return await Promise.race([lookup, cut]);
      } finally {
        clearTimeout(timer);
        lookup.catch(() => undefined);
      }
    },
  };
};

/** Test/e2e only: HERO_WEATHER_PIN=<weather> forces the hero's weather for every
    phase (scripts/e2e/start-pinned.mjs passes it through). Unset in production. */
const pinnedWeather = (env: Record<string, string | undefined>) => {
  const v = env.HERO_WEATHER_PIN;
  return (WEATHERS as readonly string[]).includes(v ?? "")
    ? (v as Weather)
    : undefined;
};

export interface HeroScene {
  /** The pack id, or undefined when only the fallback pack exists. */
  pack: string | undefined;
  /** The resolved weather the overlay follows ("clear" when unknown or slow). */
  weather: Weather;
}

/**
 * The hero for this request: the pack id (as before) and the resolved
 * weather. The pack never depends on the weather; a timeout or failure
 * leaves the fallback pack and clear weather.
 */
export async function resolveHeroScene({
  now = () => new Date(),
  deps = () => sceneDepsFromEnv(),
  registry = HERO_PACKS,
  fallback = FALLBACK_HERO_PACK,
  resolve = resolveScene,
  budgetMs = HERO_RESOLVE_BUDGET_MS,
  log = (m, err) => console.warn("[hero-scene] " + m, err ?? ""),
  env = process.env,
}: HeroSceneOptions = {}): Promise<HeroScene> {
  const pin = pinnedWeather(env);
  if (!heroPacksCanVary(registry))
    return { pack: undefined, weather: pin ?? "clear" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((done) => {
    timer = setTimeout(() => done(null), budgetMs);
  });
  try {
    const state = await Promise.race([
      resolve(now(), heroDeps(deps(), registry, fallback, budgetMs)),
      timeout,
    ]);
    if (!state) {
      log("scene state took > " + budgetMs + " ms; showing " + fallback.id);
      return { pack: fallback.id, weather: pin ?? "clear" };
    }
    return {
      pack: pickHeroPack(state.sceneId, registry, fallback).id,
      weather: pin ?? state.weather,
    };
  } catch (err) {
    log("scene state failed; showing " + fallback.id, err);
    return { pack: fallback.id, weather: pin ?? "clear" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The pack id for this request, or undefined when only the fallback pack
 * exists (the client then renders the fallback, exactly as before).
 */
export async function resolveHeroPack(
  opts: HeroSceneOptions = {},
): Promise<string | undefined> {
  return (await resolveHeroScene(opts)).pack;
}
