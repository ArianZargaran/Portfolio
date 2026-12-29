import { useEffect, useRef, useState } from "react";

/**
 * Painted hover / keyboard-focus art for the four hero hotspots that had no
 * object animation of their own (notebook -> /articles, lego -> /case-studies,
 * laptop -> /work, bookshelf -> /resume,
 * queen-poster -> /about, phone -> /contact, headphones -> /podcast). Laptop composition only: the art is
 * painted on the 1440x900 laptop still.
 *
 * Pure decoration: aria-hidden and pointer-events: none, so the hotspot links
 * stay the only interactive thing. Lego, laptop and bookshelf stay CSS-only
 * (:has() on the hovered / focus-visible link sets their background images).
 *
 * Notebook v3 (Ari t1150s6846): on the laptop composition the notebook is a
 * toggle on the desk, not a link. The 1st click / Enter / Space plays the
 * 13-frame painted sequence forward and holds the open, lit spread (also
 * after the mouse leaves). Once open, the next click / Enter / Space on the
 * notebook or its label ("Read articles →") goes to /articles; Esc or a
 * pointer press outside the notebook closes it in reverse (Dec 29 2026).
 * Hover or focus while closed only shows the tooltip and a soft cover
 * highlight. The sequence sheet loads on the first hover, focus or click
 * (data-nb-ready). Tablet / mobile and no-JS keep the plain /articles link.
 */

export function HotspotHoverLayers({ phase }: { phase: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hh = ref.current;
    if (!hh) return;
    let cleanup: (() => void) | undefined;
    let gone = false;
    void import("./notebook-toggle").then((m) => {
      if (!gone) cleanup = m.bindNotebookToggle(hh);
    });
    return () => {
      gone = true;
      cleanup?.();
    };
  }, []);
  return (
    <div className="hh" aria-hidden="true" data-phase={phase} ref={ref}>
      <div className="hh_nb hh_nb-seq" />
      <div className="hh_nb hh_nb-hint" />
      <div className="hh_nb hh_nb-glow" />
      <div className="hh_lap">
        <div className="hh_lap-lift" />
      </div>
      <div className="hh_light hh_shelf" />
      <div className="hh_light hh_shelf-shim" />
      <div className="hh_light hh_xw-cub" />
      <div className="hh_xw">
        <div className="hh_xw-hull" />
      </div>
      <div className="hh_light hh_xw-fx" />
      <div className="hh_light hh_xw-eng" />
      <div className="hh_light hh_xw-plume" />
      <div className="hh_light hh_queen" />
      <div className="hh_light hh_queen-glints" />
      <div className="hh_light hh_queen-sheen" />
      <div className="hh_light hh_phone" />
      <div className="hh_light hh_phone-glints" />
      <div className="hh_light hh_phone-sheen" />
      <div className="hh_light hh_hp" />
      <div className="hh_light hh_hp-glints" />
      <div className="hh_light hh_hp-sheen" />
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
