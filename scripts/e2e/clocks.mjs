/**
 * Test-only wall clocks for e2e (America/Chicago) on Wed 25 Nov 2026,
 * a CST day the unit tests already use. Dallas that day: sunrise 07:06,
 * golden hour 16:22, sunset/dusk 17:22, night 18:07. Dusk is only 45
 * minutes, so the default pin is a few minutes in (17:25): the full
 * Cypress suite is about 1.5 minutes and stays inside the slot.
 *
 * Used only by scripts/e2e/*; nothing under app/ imports this.
 */
export const PHASE_CLOCKS = {
  dawn: "2026-11-25T12:30:00.000Z", // 06:30 CT
  morning: "2026-11-25T15:00:00.000Z", // 09:00 CT
  noon: "2026-11-25T18:00:00.000Z", // 12:00 CT
  afternoon: "2026-11-25T21:00:00.000Z", // 15:00 CT
  "golden-hour": "2026-11-25T22:45:00.000Z", // 16:45 CT
  dusk: "2026-11-25T23:25:00.000Z", // 17:25 CT
  night: "2026-11-26T03:00:00.000Z", // 21:00 CT
};

/** Default pin for `npm run test:e2e:run` / `test:e2e:hero`. */
export const DUSK_PIN = PHASE_CLOCKS.dusk;
