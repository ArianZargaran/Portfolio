import { useEffect, useRef, useState } from "react";

import type { TimeOfDay } from "~/scene/vocab";
import {
  createWeatherEngine,
  type WeatherEngine,
  type WeatherMode,
} from "~/scene/weather/weather-engine";
import type { WeatherKind } from "~/scene/weather/weather-kind";

/**
 * The cloudy / rain window overlay (lazy chunk: WeatherMount imports it only
 * when the resolved weather is cloudy, rain or storm, so `clear` visits never
 * fetch this chunk or /weather/*). Two canvases over the laptop composition:
 * the window glass (clouds, foliage, rain) and the room grade (multiply,
 * overcast light with the sun patches removed, Ari cut out). Everything is
 * painted in weather-engine.ts; this component owns the canvases and the
 * engine's lifetime: unmount cancels the animation frame and drops every
 * offscreen canvas. aria-hidden and pointer-events: none (scene.css .wx).
 *
 * mode: "live" animates (12 fps, exact periodic motion), "paused" holds the
 * current frame (the scene freeze, WCAG 2.2.2), "static" draws ONE frame
 * and runs no loop (prefers-reduced-motion, Save-Data, a still-only visit).
 */
export default function HeroWeatherOverlay({
  phase,
  kind,
  storm = false,
  mode,
}: {
  phase: TimeOfDay;
  kind: WeatherKind;
  storm?: boolean;
  mode: WeatherMode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const glassRef = useRef<HTMLCanvasElement>(null);
  const gradeRef = useRef<HTMLCanvasElement>(null);
  const engine = useRef<WeatherEngine | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const glass = glassRef.current;
    const grade = gradeRef.current;
    if (!glass || !grade) return;
    const e = createWeatherEngine({
      glass,
      grade,
      frame: rootRef.current?.parentElement ?? null,
      phase,
      kind,
      storm,
      mode: modeRef.current,
      onReady: () => setReady(true),
    });
    engine.current = e;
    return () => {
      e.destroy();
      engine.current = null;
    };
  }, [phase, kind, storm]);

  useEffect(() => {
    engine.current?.setMode(mode);
  }, [mode]);

  return (
    <div
      ref={rootRef}
      className="wx"
      aria-hidden="true"
      data-weather={storm ? "storm" : kind}
      data-phase={phase}
      data-mode={mode}
      data-ready={ready ? "" : undefined}
    >
      <canvas ref={gradeRef} className="wx_grade" width={720} height={450} />
      <canvas ref={glassRef} className="wx_glass" width={372} height={404} />
    </div>
  );
}
