import { useRouteLoaderData } from "react-router";

import { heroPackById, type HeroPack } from "~/scene/hero-packs";

/**
 * The hero pack the server resolved for this document (root loader,
 * app/server/hero-scene.server.ts). Pure on the loader data, so server
 * render and hydration agree; no clock is read here. Missing data (an
 * error boundary, the dormant registry) or an unknown id -> the dusk pack.
 */
export function useHeroPack(): HeroPack {
  const data = useRouteLoaderData<{ heroPack?: string }>("root");
  return heroPackById(data?.heroPack);
}
