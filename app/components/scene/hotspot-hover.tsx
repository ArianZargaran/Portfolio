import { useEffect, useState } from "react";

/**
 * Painted hover / keyboard-focus art for the four hero hotspots that had no
 * object animation of their own (notebook -> /articles, lego -> /case-studies,
 * laptop -> /work, bookshelf -> /resume). Laptop composition only: the art is
 * painted on the 1440x900 laptop still.
 *
 * Pure decoration: aria-hidden and pointer-events: none, so the hotspot links
 * stay the only interactive thing and keep their names and navigation. No
 * listener is added and no hover state is tracked in JS; scene.css switches the layers on with
 * :has() on the hovered / focus-visible link, and only then sets the
 * background images, so nothing under /hotspots/ is fetched before the first
 * hover or focus. The notebook art is the locked D6b notebook (half-open and
 * open spread), graded per time of day (data-phase on the frame).
 */
export function HotspotHoverLayers({ phase }: { phase: string }) {
  return (
    <div className="hh" aria-hidden="true" data-phase={phase}>
      <div className="hh_nb hh_nb-half" />
      <div className="hh_nb hh_nb-open" />
      <div className="hh_nb hh_nb-glow" />
      <div className="hh_lap">
        <div className="hh_lap-lift" />
      </div>
      <div className="hh_light hh_shelf" />
      <div className="hh_light hh_shelf-shim" />
      <div className="hh_light hh_xw" />
      <div className="hh_light hh_xw-eng" />
    </div>
  );
}

/**
 * Client-only mount: the server HTML of the hero stays byte-identical to the
 * f957824 baseline the time-of-day guards pin (scene-tod*.test.tsx), as the
 * weather overlay does. The layers are pure decoration with no JS behaviour,
 * so nothing is lost before hydration; hover / focus art appears once the
 * page is interactive.
 */
export function HotspotHover({ phase }: { phase: string }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? <HotspotHoverLayers phase={phase} /> : null;
}
