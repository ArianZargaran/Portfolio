/**
 * Test-only: start the production preview (scripts/serve.mjs) with Date
 * pinned to FAKE_NOW (default: a few minutes into dusk on 2026-11-25).
 * The pin is applied only to this server tree via NODE_OPTIONS=--import
 * of fakeclock.mjs, so Cypress and the app bundle never see it.
 * SCENE_CALENDAR_PROVIDER=none keeps the empty-calendar default (no
 * network, no calendar secret). HERO_WEATHER_PIN defaults to clear so tests
 * don't depend on live weather. Override FAKE_NOW, PORT or HERO_WEATHER_PIN
 * as needed.
 */
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { DUSK_PIN, PHASE_CLOCKS } from "./clocks.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const clock = resolve(here, "fakeclock.mjs");
const serve = resolve(here, "../serve.mjs");
const iso = process.env.FAKE_NOW ?? DUSK_PIN;
if (!Number.isFinite(Date.parse(iso))) {
  console.error(`start-pinned: FAKE_NOW is not a valid date: ${iso}`);
  process.exit(1);
}
const phase =
  Object.entries(PHASE_CLOCKS).find(([, v]) => v === iso)?.[0] ?? "custom";
const extra = `--import ${clock}`;
const prior = process.env.NODE_OPTIONS;
const child = spawn(process.execPath, [serve], {
  stdio: "inherit",
  env: {
    ...process.env,
    FAKE_NOW: iso,
    // Deterministic empty-calendar defaults for e2e (the hero pack follows
    // the pinned clock). Do not print the rest of the environment.
    SCENE_CALENDAR_PROVIDER: "none",
    HERO_WEATHER_PIN: process.env.HERO_WEATHER_PIN || "clear",
    NODE_OPTIONS: prior ? `${prior} ${extra}` : extra,
  },
});
console.log(`e2e server: Date pinned to ${iso} (${phase})`);
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
