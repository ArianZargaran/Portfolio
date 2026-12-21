import {
  lazy,
  Suspense,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";

import { afterLoadAndIdle } from "~/components/scene/hero-mount";
import { useHeroFreeze } from "~/components/scene/use-hero-freeze";
import {
  LAPTOP_MQ,
  useMotionAllowed,
} from "~/components/scene/use-motion-allowed";
import type { TimeOfDay, Weather } from "~/scene/vocab";
import { isStorm, weatherKind } from "~/scene/weather/weather-kind";

/* The one import() of the overlay chunk: it runs only when this component
   renders the overlay (weather is cloudy / rain / storm, laptop composition,
   after load + idle). A `clear` visit never evaluates it. */
const HeroWeatherOverlay = lazy(() => import("./hero-weather-overlay"));

const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(LAPTOP_MQ);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const laptopNow = () => window.matchMedia(LAPTOP_MQ).matches;
const never = () => false;
/** The laptop composition is on screen (false on the server and the first client render). */
const useLaptop = () => useSyncExternalStore(subscribe, laptopNow, never);

/**
 * Mounts the weather overlay over the laptop still / hero motion. Separate
 * from HeroMount on purpose: the overlay must also show for reduced motion,
 * Save-Data and a still-only pack (as one static frame), when the hero motion
 * does not mount at all. Nothing is fetched for `clear`, snow or fog (not
 * painted yet), or for the tablet / mobile compositions (their collages
 * have a different window; the overlay would not line up).
 *
 * Animated only while the hero motion is allowed and not frozen; otherwise
 * it is one static frame (reduced motion) or holds its frame (frozen).
 */
export function WeatherMount({
  weather,
  phase,
}: {
  weather: Weather;
  phase: TimeOfDay;
}) {
  const kind = weatherKind(weather);
  const laptop = useLaptop();
  const allowed = useMotionAllowed();
  const { frozen } = useHeroFreeze();
  const [ready, setReady] = useState(false);
  const wanted = kind !== null && laptop;
  useEffect(
    () => (wanted ? afterLoadAndIdle(() => setReady(true)) : undefined),
    [wanted],
  );
  if (!kind || !wanted || !ready) return null;
  return (
    <Suspense fallback={null}>
      <HeroWeatherOverlay
        phase={phase}
        kind={kind}
        storm={isStorm(weather)}
        mode={allowed ? (frozen ? "paused" : "live") : "static"}
      />
    </Suspense>
  );
}
