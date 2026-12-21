# Weather overlay (cloudy / rain)

A client-only layer over the **laptop** composition (1440x900) that repaints
the desk window (overcast sky, wet foliage, rain) and grades the room
(overcast light, sun patches removed) for `cloudy`, `rain` and `storm`
(storm = heavier rain). `clear` (and snow / fog, not painted yet) has no
overlay: no chunk, no /weather/\* request, no change to the loader data.

## Wiring

- Server: `resolveHeroScene()` (app/server/hero-scene.server.ts) returns the
  pack id and the weather. The pack never depends on weather. The live
  weather lookup is cut off `HERO_WEATHER_MARGIN_MS` (60 ms) before the
  hero budget (400 ms), so a slow or failed lookup is `clear`, never a delay
  beyond the existing budget; the lookup keeps running into its 15-minute cache.
  Test/e2e only: `HERO_WEATHER_PIN=<weather>` forces the weather
  (scripts/e2e/start-pinned.mjs passes the environment through).
- Root loader: `heroWeather` is added only when the weather is not clear.
- Client: `SceneShell` renders `WeatherMount`, which after load + idle lazy-imports
  `hero-weather-overlay.tsx` (the engine is app/scene/weather/weather-engine.ts).
  `weather-kind.ts` is the only weather code on the critical path.
- Mode: `live` (12 fps) while the hero motion is allowed, `paused` while the scene
  is frozen (WCAG 2.2.2), `static` (one frame, no loop) for prefers-reduced-motion,
  Save-Data and still-only visits.

## Looks

- Window: two baked cloud tiles tinted per phase, the phase's clean foliage plate
  graded overcast, and for rain: wet-glass haze, three depths of streaks, baked bead
  sprites, rivulets. Everything is clipped to the baked glass mask (public/weather/mask.webp).
- Room: a multiply grade; the baked sun-patch map (sun-<phase>.webp, none for night)
  is dimmed and cooled so the sunlit wall / floor / desk match their shade.
- Ari is never painted over: the baked silhouette (ari.webp) plus a live occluder
  (weather-occluder.ts) that diffs the playing clip against the still and cuts out
  whatever moves, so every reaction clip is covered without per-clip data.
- Loop: every motion is an exact periodic function of time with period 96 s, so there
  is no seam at the wrap.

## Budget

public/weather is ~292 KB for all seven phases (a visit loads one phase's files).
Tests: app/scene/weather/weather.test.ts, weather-mount.test.tsx,
hero-weather-overlay.test.tsx, use-hero-weather.test.tsx, hero-scene.server.test.ts.
