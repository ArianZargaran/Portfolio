/**
 * Test-only: run cypress/e2e/hero-tod.cy.ts and hero-phases.cy.ts once per time-of-day phase,
 * each against a production server whose Date is pinned (start-pinned.mjs).
 * Requires a prior `npm run build` (pretest:e2e:tod). Fail-fast.
 */
import { spawn } from "node:child_process";

import { PHASE_CLOCKS } from "./clocks.mjs";

const PORT = process.env.PORT ?? "8812";
const URL = `http://localhost:${PORT}`;
const phases = Object.entries(PHASE_CLOCKS);

const run = (name, iso) =>
  new Promise((resolve, reject) => {
    console.log(`\n=== hero-tod @ ${name} (${iso}) ===`);
    const child = spawn(
      "npx",
      [
        "start-server-and-test",
        "start:e2e",
        URL,
        "npx cypress run --spec cypress/e2e/hero-tod.cy.ts,cypress/e2e/hero-phases.cy.ts",
      ],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          PORT,
          FAKE_NOW: iso,
          HERO_WEATHER_PIN: process.env.HERO_WEATHER_PIN || "clear",
        },
        shell: false,
      },
    );
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`hero-tod @ ${name} exited ${code}`));
    });
  });

let failed = 0;
for (const [name, iso] of phases) {
  try {
    await run(name, iso);
  } catch (err) {
    console.error(String(err));
    failed = 1;
    break;
  }
}
if (!failed)
  console.log(`\nhero-tod: ${phases.length}/${phases.length} phases passed`);
process.exit(failed);
