/**
 * Test-only Date pin, loaded with `node --import` / NODE_OPTIONS=--import
 * on the e2e *server* process only (scripts/e2e/start-pinned.mjs). It is
 * not imported by any app or production code, and it does not invent a
 * test clock variable those modules can read.
 *
 * Shifts Date.now() / `new Date()` to FAKE_NOW (ISO-8601) and lets time
 * run forward from there, so a production build can be exercised in a
 * chosen time-of-day phase. Does nothing if FAKE_NOW is missing or not
 * a valid date. The browser clock is unaffected.
 */
const target = Date.parse(process.env.FAKE_NOW ?? "");
if (Number.isFinite(target)) {
  const RealDate = Date;
  const offset = target - RealDate.now();
  class FakeDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + offset);
      else super(...args);
    }
    static now() {
      return RealDate.now() + offset;
    }
  }
  globalThis.Date = FakeDate;
}
