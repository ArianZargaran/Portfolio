import type { CSSProperties, ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useRouteLoaderData } from "react-router";

import { HeroMount } from "~/components/scene/hero-mount";
import { HotspotHover } from "~/components/scene/hotspot-hover";
import {
  FREEZE_HINT_ID,
  SceneFreezeControls,
  sceneLabel,
  useSceneFreezeHandlers,
} from "~/components/scene/scene-freeze";
import { SceneSound } from "~/components/scene/scene-sound";
import { SceneStill } from "~/components/scene/scene-still";
import { useHeroPack, useHeroWeather } from "~/components/scene/use-hero-pack";
import { useMotionAllowed } from "~/components/scene/use-motion-allowed";
import { WeatherMount } from "~/components/scene/weather-mount";
import { DEFAULT_FEATURES, type Features } from "~/features";
import { heroFreeze } from "~/scene/hero/freeze";
import {
  HIT_OBJECTS,
  rectToPercent,
  stackIndex,
  zoomOrigin,
} from "~/scene/hit-areas";
import { STILL_SOURCES } from "~/scene/still";

const LAPTOP = STILL_SOURCES.find((s) => s.breakpoint === "laptop")!;

/**
 * Interim tablet & mobile page list (<=1024px, Ari Dec 29, 2026):
 * all 7 routes shown clearly below the uncropped V12 still.
 */
export const INTERIM_PAGES = [
  {
    id: "queen-poster",
    label: "About",
    caption: "Story and timeline",
    href: "/about",
  },
  {
    id: "bookshelf",
    label: "Resume",
    caption: "Experience and PDF",
    href: "/resume",
  },
  {
    id: "laptop",
    label: "Work",
    caption: "Selected engineering & design",
    href: "/work",
  },
  {
    id: "lego",
    label: "Case studies",
    caption: "Deep dives and architecture",
    href: "/case-studies",
  },
  {
    id: "notebook",
    label: "Articles",
    caption: "Notes from the notebook",
    href: "/articles",
  },
  {
    id: "headphones",
    label: "Podcast",
    caption: "SWE — daily software engineering",
    href: "/podcast",
  },
  {
    id: "phone",
    label: "Contact",
    caption: "Get in touch",
    href: "/contact",
  },
] as const;

/** The polite status after a pause or play. */
const statusText = (frozen: boolean) =>
  frozen ? "Scene animation paused" : "Scene animation playing";

/**
 * The still-frame scene: server-rendered V12 still plus desktop hotspot links
 * (>=1025px) and an interim 7-page list below the still on tablet and mobile
 * (<=1024px). Needs no JS and has no motion, so it is also the reduced-motion
 * and no-JS version of the scene.
 *
 * When the hero motion can run, the frame becomes a focusable
 * role="group" whose name says how to pause (WCAG 2.2.2; see
 * scene-freeze.tsx and docs/hero-player.md). It is a group, not a button,
 * so the hotspot links inside stay links for screen readers.
 */
export function SceneShell({
  focus,
  decorative = false,
  motion = false,
  children,
}: {
  /** Home only: lazy-load the hero motion over the still (laptop, motion allowed). */
  motion?: boolean;
  /** Object id the still is "already zoomed" to on a deep link. */
  focus?: string;
  /** True on content routes, where the page heading names the place. */
  decorative?: boolean;
  children?: ReactNode;
}) {
  const focused = HIT_OBJECTS.find((o) => o.id === focus);
  const features =
    useRouteLoaderData<{ features: Features }>("root")?.features ??
    DEFAULT_FEATURES;
  const allowed = useMotionAllowed();
  const pack = useHeroPack();
  // Weather (cloudy / rain overlay): the server-resolved weather; clear = nothing loads.
  const weather = useHeroWeather();
  const hasMotion = motion && !focused && pack.motion !== null;
  const animated = hasMotion && allowed;
  const frameRef = useRef<HTMLDivElement>(null);
  const [announcement, setAnnouncement] = useState("");
  const announce = useCallback(
    (frozen: boolean) => setAnnouncement(statusText(frozen)),
    [],
  );
  const frozen = useSceneFreezeHandlers(frameRef, animated, announce);
  useEffect(() => {
    setAnnouncement((a) => (a ? statusText(frozen) : a));
  }, [frozen]);
  /* Static transform, no transition: deep links land already zoomed on the
     V12 laptop composition, motion-free. */
  const zoomVars = focused
    ? {
        "--zoom-origin-laptop": zoomOrigin(
          focused.rects.laptop[0],
          LAPTOP.width,
          LAPTOP.height,
        ),
      }
    : undefined;
  return (
    <div
      className={focused ? "scene scene--zoomed" : "scene"}
      data-focus={focused?.id}
      style={zoomVars as CSSProperties | undefined}
    >
      <div className="scene_stage">
        {/* F1 sits before the group in the DOM, so it is the first Tab stop
          of the hero (review N6); the group (Enter/Space) comes next. */}
        {animated ? (
          <SceneFreezeControls
            frozen={frozen}
            announcement={announcement}
            onToggle={() => announce(heroFreeze().toggle("keyboard"))}
          />
        ) : null}
        {/* Opt-in ambient sound (muted by default; engine loads on click). */}
        {motion && !focused ? (
          <SceneSound weather={weather} phase={pack.serves.time} />
        ) : null}
        <div
          ref={frameRef}
          className="scene_frame"
          {...(animated
            ? {
                role: "group",
                tabIndex: 0,
                "aria-label": sceneLabel(frozen),
                "aria-describedby": FREEZE_HINT_ID,
                "data-frozen": frozen ? "" : undefined,
              }
            : {})}
        >
          {/* Both the home scene and the scene atop content pages are visible
            on first load, so load either eagerly with high priority. */}
          <SceneStill decorative={decorative} priority pack={pack} />
          {hasMotion ? (
            <HeroMount
              motion={pack.motion ?? undefined}
              rotationPrefetch={features.heroRotationPrefetch}
              rotationNod={features.heroRotationNod}
              s5Phone={features.heroS5Phone}
            />
          ) : null}
          {motion && !focused ? (
            <WeatherMount weather={weather} phase={pack.serves.time} />
          ) : null}
          {/* Painted hover / focus art for desktop hotspots (laptop composition
            only; CSS only, nothing fetched until hover/focus). */}
          {!focused ? <HotspotHover phase={pack.serves.time} /> : null}
          <nav
            className="scene_hits scene_hits--laptop"
            aria-label="Scene"
          >
            {HIT_OBJECTS.map((o) =>
              o.rects.laptop.map((r, i) => (
                <Link
                  key={`${o.id}-${i}`}
                  to={o.href}
                  className="scene_hit"
                  data-object={o.id}
                  aria-current={focus === o.id ? "page" : undefined}
                  style={
                    {
                      ...rectToPercent(r, LAPTOP.width, LAPTOP.height),
                      zIndex: stackIndex("laptop", o.id),
                    } as CSSProperties
                  }
                  {...(i > 0 ? { "aria-hidden": true, tabIndex: -1 } : {})}
                >
                  <span className="scene_hit-label">{o.label}</span>
                </Link>
              )),
            )}
          </nav>
        </div>
      </div>
      {!focused ? (
        <nav className="scene_mobile-nav" aria-label="Pages">
          <div className="scene_mobile-header">
            <p className="scene_mobile-name">Arian Zargaran</p>
            <p className="scene_mobile-role">Design Engineer</p>
          </div>
          <ul className="scene_mobile-list">
            {INTERIM_PAGES.map((page) => (
              <li key={page.href} className="scene_mobile-item">
                <Link
                  to={page.href}
                  className="scene_mobile-link"
                  data-object={page.id}
                >
                  <span className="scene_mobile-link-text">
                    <span className="scene_mobile-link-label">
                      {page.label}
                    </span>
                    <span className="scene_mobile-link-caption">
                      {page.caption}
                    </span>
                  </span>
                  <span className="scene_mobile-link-arrow" aria-hidden="true">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {children}
    </div>
  );
}
