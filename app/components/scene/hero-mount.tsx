import { lazy, Suspense, useEffect, useState } from "react";

import { useHeroFreeze } from "~/components/scene/use-hero-freeze";
import { useMotionAllowed } from "~/components/scene/use-motion-allowed";
import { heroLeft } from "~/scene/hero/leave";
import type { PhaseMedia } from "~/scene/hero/phase-media";
import type { HeroMotionId } from "~/scene/hero-packs";

const HeroPlayer = lazy(() => import("./hero-player"));

/** Resolves after the window load event, then an idle slot (or 1.5 s). */
export function afterLoadAndIdle(cb: () => void): () => void {
  let cancelled = false;
  let idle: number | undefined;
  const go = () => {
    if (cancelled) return;
    const ric = window.requestIdleCallback;
    idle = ric
      ? ric(() => !cancelled && cb(), { timeout: 1500 })
      : window.setTimeout(() => !cancelled && cb(), 200);
  };
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener("load", go);
    if (idle !== undefined) {
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      window.clearTimeout(idle);
    }
  };
}

/**
 * Mounts the hero motion over the SSR still, client-side only, after first
 * paint and the load event. Nothing is fetched (no JS chunk, no media) for
 * reduced motion, Save-Data/2G, or the tablet/mobile compositions; the
 * still and its hit areas stay as they are. Reacts to the media queries
 * changing (e.g. the user turns on reduced motion) and to the shared
 * freeze state (scene/hero/freeze.ts).
 *
 * The motion is the hero pack's time-of-day phase. Dusk is the locked set
 * and mounts at once. Any other phase first loads its own clip pack (a lazy
 * chunk with that phase's 64 URLs, scene/hero/phase-media.ts), only once
 * motion is allowed and the page is loaded and idle, then mounts the player
 * with it; no other phase's pack is ever requested. The player is keyed by
 * phase, so a phase change is a clean remount (the old phase's clips and
 * blobs are disposed, visit-media.ts).
 */
export function HeroMount({
  motion = "dusk",
  rotationPrefetch = false,
  rotationNod = false,
  s5Phone = false,
}: {
  /** The time-of-day phase whose clip pack plays (the hero pack's motion). Defaults to dusk. */
  motion?: HeroMotionId;
  /** FEATURE_HERO_ROTATION_PREFETCH (the server flag is on by default since 6 Dec 2026; this prop defaults to false). */
  rotationPrefetch?: boolean;
  /** FEATURE_HERO_ROTATION_NOD (off by default). */
  rotationNod?: boolean;
  /** FEATURE_HERO_S5_PHONE (the server flag is on by default since 20 Dec 2026, S5 is locked; this prop defaults to false). */
  s5Phone?: boolean;
}) {
  const [ready, setReady] = useState(false);
  const allowed = useMotionAllowed();
  const { frozen } = useHeroFreeze();
  // F3: a visitor who froze the scene earlier gets the still only, and no
  // player chunk or media, until they press play. Freezing a running player
  // keeps it mounted and holds its current frame (instant stop).
  const [mounted, setMounted] = useState(false);
  const show = ready && allowed && (!frozen || mounted);

  useEffect(() => afterLoadAndIdle(() => setReady(true)), []);
  // Leaving home (this component unmounts; a resize only unmounts the
  // player): reaction downloads in flight are aborted (scene/hero/leave.ts).
  useEffect(() => heroLeft, []);
  useEffect(() => {
    if (show) setMounted(true);
  }, [show]);

  // A non-dusk phase's pack: loaded when the player is about to mount, and
  // not before (no chunk for reduced motion, Save-Data, 2G, tablet/mobile).
  // A failed load leaves the still alone.
  const [loaded, setLoaded] = useState<PhaseMedia | null>(null);
  useEffect(() => {
    if (!show || motion === "dusk") return;
    let cancelled = false;
    import("~/scene/hero/phase-media")
      .then((m) => m.loadPhaseMedia(motion))
      .then(
        (m) => !cancelled && setLoaded(m),
        () => undefined,
      );
    return () => {
      cancelled = true;
    };
  }, [show, motion]);
  const media = motion === "dusk" ? undefined : loaded;

  if (!show || (motion !== "dusk" && media?.id !== motion)) return null;
  return (
    <Suspense fallback={null}>
      <HeroPlayer
        key={motion}
        media={media ?? undefined}
        frozen={frozen}
        rotationPrefetch={rotationPrefetch}
        rotationNod={rotationNod}
        s5Phone={s5Phone}
      />
    </Suspense>
  );
}
