/**
 * Which weather overlay a resolved weather gets. Kept in its own tiny file:
 * it is the only weather code on the home page's critical path (the mount
 * glue in scene-shell); everything else is in the lazy overlay chunk.
 */
import type { Weather } from "~/scene/vocab";

export type WeatherKind = "cloudy" | "rain";

/** The overlay a resolved weather gets; null = none (nothing is loaded). */
export function weatherKind(w: Weather | null | undefined): WeatherKind | null {
  if (w === "cloudy") return "cloudy";
  if (w === "rain" || w === "storm") return "rain";
  return null;
}
export const isStorm = (w: Weather | null | undefined) => w === "storm";
