import { useEffect, useRef, useState } from "react";

import type { Soundscape } from "~/components/scene/ambient-engine";
import { useHeroFreeze } from "~/components/scene/use-hero-freeze";
import type { TimeOfDay, Weather } from "~/scene/vocab";

/** Test hook: counts engine loads (the dynamic import below). */
export const soundEngineLoads = { count: 0 };

const loadEngine = () => {
  soundEngineLoads.count++;
  return import("~/components/scene/ambient-engine");
};

/** True when the browser exposes a Web Audio constructor (checked before
    the toggle turns "on", so an unsupported browser stays muted). */
const webAudioSupported = () => {
  const w = globalThis as unknown as {
    AudioContext?: unknown;
    webkitAudioContext?: unknown;
  };
  return typeof (w.AudioContext ?? w.webkitAudioContext) === "function";
};

/**
 * Opt-in ambient sound toggle for the home scene. Muted on every page load:
 * no AudioContext is created and the audio engine chunk is not fetched until
 * the visitor clicks (or presses Enter / Space on) the button. Client-only
 * (rendered after hydration), so the server HTML of the hero is unchanged.
 * Follows the hero pause (data-frozen) and background tabs: the engine fades
 * out and suspends, and fades back in if sound is still on.
 */
export function SceneSound({
  weather,
  phase,
}: {
  weather: Weather;
  phase: TimeOfDay;
}) {
  const [mounted, setMounted] = useState(false);
  const [on, setOn] = useState(false);
  const { frozen } = useHeroFreeze();
  const engine = useRef<Soundscape | null>(null);
  const want = useRef(false);
  const loading = useRef(false);
  const failed = useRef(false);
  const alive = useRef(true);
  const scene = useRef({ weather, phase, frozen });
  scene.current = { weather, phase, frozen };

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    engine.current?.setScene(weather, phase);
  }, [weather, phase]);
  useEffect(() => {
    engine.current?.setFrozen(frozen);
  }, [frozen]);

  useEffect(() => {
    alive.current = true;
    const onVis = () => engine.current?.setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive.current = false;
      document.removeEventListener("visibilitychange", onVis);
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);

  /** Return the toggle to its muted state (aria-pressed=false). */
  const stayMuted = () => {
    want.current = false;
    setOn(false);
  };

  const toggle = () => {
    const turningOn = !want.current;
    // Review N3: never show "on" when nothing can play.
    if (
      turningOn &&
      !engine.current &&
      (!webAudioSupported() || failed.current)
    )
      return;
    const next = turningOn;
    want.current = next;
    setOn(next);
    if (engine.current) {
      engine.current.setEnabled(next);
      return;
    }
    if (!next || loading.current) return;
    loading.current = true;
    loadEngine()
      .then((m) => {
        loading.current = false;
        if (!alive.current || engine.current) return;
        const e = m.createLiveSoundscape({
          weather: scene.current.weather,
          phase: scene.current.phase,
        });
        if (!e) {
          // Web Audio unavailable or the context failed to start: stay muted.
          failed.current = true;
          stayMuted();
          return;
        }
        engine.current = e;
        e.setScene(scene.current.weather, scene.current.phase);
        e.setFrozen(scene.current.frozen);
        e.setHidden(document.hidden);
        e.setEnabled(want.current);
      })
      .catch(() => {
        loading.current = false;
        // Engine chunk failed to load: nothing can play, so stay muted.
        if (!engine.current) stayMuted();
      });
  };

  if (!mounted) return null;
  return (
    <button
      type="button"
      className="scene_sound"
      aria-pressed={on}
      aria-label={on ? "Mute ambient sound" : "Play ambient sound"}
      title={on ? "Mute ambient sound" : "Play ambient sound"}
      onClick={toggle}
    >
      <svg
        viewBox="0 0 24 24"
        width="20"
        height="20"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
        {on ? (
          <path
            d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M16.5 9.5l5 5m0-5l-5 5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        )}
      </svg>
    </button>
  );
}
