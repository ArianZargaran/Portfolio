import { HERO_PACKS, type HeroPack } from "~/scene/hero-packs";
import type { TimeOfDay } from "~/scene/vocab";

import { MockCalendarProvider, NoCalendarProvider } from "./calendar/mock";
import { HERO_RESOLVE_BUDGET_MS, resolveHeroPack } from "./hero-scene.server";
import {
  resolveScene,
  type SceneDeps,
  type SceneState,
} from "./scene-state.server";
import { timeSlot, zonedWallTimeToDate } from "./time.server";
import { DALLAS } from "./weather.server";

/* Time of day (t1046s5717): the server picks the hero pack once per
   document. Clock, calendar, weather and geocoder are all injected; nothing
   here touches the network. */

const CHI = "America/Chicago";
/** Wall time in Chicago on Wed Nov 25 2026 (CST). */
const at = (h: number, mi = 0) =>
  zonedWallTimeToDate(2026, 11, 25, h, mi, 0, CHI);

/** One clock time per phase on Nov 25 2026 (Dallas sun: ~7:14 / ~17:22). */
const PHASE_TIMES: [TimeOfDay, number, number][] = [
  ["dawn", 7, 0],
  ["morning", 9, 0],
  ["noon", 12, 30],
  ["afternoon", 15, 0],
  ["dusk", 17, 0],
  ["night", 21, 0],
];

const DUSK_ID = "desk-coding-dusk-clear";
const pack = (
  id: string,
  spot: HeroPack["serves"]["spot"],
  activity: HeroPack["serves"]["activity"],
  time: TimeOfDay,
): HeroPack => ({
  id,
  serves: { base: "home-office", spot, activity, time, weather: "*" },
  laptop: { srcSet: [{ src: `/scene/${id}.webp`, width: 1440 }], alt: id },
  motion: null,
  lock: "TEST",
});
/** Today's registry plus desk packs for morning, noon and night. */
const FUTURE = [
  ...HERO_PACKS,
  pack("desk-morning", "desk", "coding", "morning"),
  pack("desk-noon", "desk", "coding", "noon"),
  pack("desk-night", "desk", "coding", "night"),
];

function emptyCalendarDeps(
  weather: SceneDeps["weather"] = async () => "clear",
) {
  const geocode = vi.fn(async () => null);
  return {
    calendar: new NoCalendarProvider(),
    weather: vi.fn(weather),
    geocode,
    log: vi.fn(),
  } satisfies SceneDeps;
}

const noNet = () =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    throw new Error("network used in a test");
  });

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("resolveHeroPack: dormant today (only the dusk pack)", () => {
  it("never calls resolveScene, never builds deps, never reads the clock", async () => {
    const fetchSpy = noNet();
    const resolve = vi.fn();
    const deps = vi.fn();
    const now = vi.fn(() => at(9));
    expect(await resolveHeroPack({ resolve, deps, now })).toBeUndefined();
    expect(await resolveHeroPack()).toBeUndefined(); // real defaults
    expect(resolve).not.toHaveBeenCalled();
    expect(deps).not.toHaveBeenCalled();
    expect(now).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("what an empty calendar resolves to (docs/hero-player.md)", () => {
  it.each(PHASE_TIMES)(
    "%s (%i:%i CT): scene ID per DEFAULT_SCENES; hero = dusk today",
    async (phase, h, mi) => {
      noNet();
      const now = at(h, mi);
      expect(timeSlot(now, { timeZone: CHI, ...DALLAS })).toBe(phase);
      const d = emptyCalendarDeps(async () => "rain");
      const state = await resolveScene(now, d);
      const expected: Record<TimeOfDay, string> = {
        dawn: "home-office.window.thinking.dawn.rain.v1",
        morning: "home-office.desk.coding.morning.rain.v1",
        noon: "home-office.kitchen.eating.noon.rain.v1",
        afternoon: "home-office.desk.designing.afternoon.rain.v1",
        // The dusk default pins clear (no live weather).
        dusk: "home-office.desk.coding.dusk.clear.v3.2",
        night: "home-office.couch.resting.night.rain.v1",
      };
      expect(state).toMatchObject({
        sceneId: expected[phase],
        time: phase,
        source: "default",
      });
      // Today's registry: dormant, the client renders dusk.
      expect(
        await resolveHeroPack({ now: () => now, deps: () => d }),
      ).toBeUndefined();
      // Forced through with today's packs only: still dusk.
      expect(
        await resolveHeroPack({
          now: () => now,
          deps: () => d,
          registry: [...HERO_PACKS, pack("unused", "bed", "resting", "dawn")],
        }),
      ).toBe(DUSK_ID);
    },
  );

  it("with desk packs for morning, noon and night, only morning (and dusk) show them on an empty calendar (review S2)", async () => {
    noNet();
    const got: Record<string, string | undefined> = {};
    for (const [phase, h, mi] of PHASE_TIMES)
      got[phase] = await resolveHeroPack({
        now: () => at(h, mi),
        deps: () => emptyCalendarDeps(),
        registry: FUTURE,
      });
    expect(got).toEqual({
      dawn: DUSK_ID, // window.thinking: no art
      morning: "desk-morning", // desk.coding.morning: painted
      noon: DUSK_ID, // kitchen.eating, not desk: S2
      afternoon: DUSK_ID, // desk.designing: no art
      dusk: DUSK_ID,
      night: DUSK_ID, // couch.resting, not desk: S2
    });
  });

  it("a calendar event for a painted scene shows its pack at any clock time", async () => {
    noNet();
    const d = {
      ...emptyCalendarDeps(),
      calendar: new MockCalendarProvider([
        {
          summary: "home-office.desk.coding.night.clear.v1",
          start: at(0),
          end: at(23, 59),
        },
      ]),
    };
    expect(
      await resolveHeroPack({
        now: () => at(12, 30),
        deps: () => d,
        registry: FUTURE,
      }),
    ).toBe("desk-night");
    // "*" time follows the clock: at noon that's the desk noon pack.
    d.calendar.events[0].summary = "home-office.desk.coding.*.*.v1";
    expect(
      await resolveHeroPack({
        now: () => at(12, 30),
        deps: () => d,
        registry: FUTURE,
      }),
    ).toBe("desk-noon");
  });
});

describe("resolveHeroPack: active registry, failure modes", () => {
  const state = (sceneId: string): SceneState => ({
    sceneId,
    time: "morning",
    weather: "clear",
    source: "default",
    expiresAt: new Date(0).toISOString(),
  });

  it("uses the injected clock exactly once and passes it to resolveScene", async () => {
    const now = vi.fn(() => at(9));
    const resolve = vi.fn(async () =>
      state("home-office.desk.coding.morning.clear.v1"),
    );
    const deps = vi.fn(() => emptyCalendarDeps());
    expect(
      await resolveHeroPack({ now, resolve, deps, registry: FUTURE }),
    ).toBe("desk-morning");
    expect(now).toHaveBeenCalledTimes(1);
    expect(resolve).toHaveBeenCalledWith(at(9), deps.mock.results[0].value);
  });

  it(`a backend slower than ${HERO_RESOLVE_BUDGET_MS} ms -> dusk, logged, no unhandled rejection`, async () => {
    vi.useFakeTimers();
    const log = vi.fn();
    let reject!: (e: Error) => void;
    const p = resolveHeroPack({
      resolve: () =>
        new Promise((_, r) => {
          reject = r;
        }),
      deps: () => emptyCalendarDeps(),
      registry: FUTURE,
      log,
    });
    await vi.advanceTimersByTimeAsync(HERO_RESOLVE_BUDGET_MS - 1);
    let settled = false;
    void p.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toBe(DUSK_ID);
    expect(log).toHaveBeenCalledWith(
      expect.stringMatching(/took > 400 ms; showing desk-coding-dusk-clear/),
    );
    reject(new Error("late failure")); // handled by the race, not thrown
    await vi.advanceTimersByTimeAsync(0);
  });

  it("a throwing resolver or deps factory -> dusk, logged", async () => {
    const log = vi.fn();
    expect(
      await resolveHeroPack({
        resolve: async () => {
          throw new Error("boom");
        },
        deps: () => emptyCalendarDeps(),
        registry: FUTURE,
        log,
      }),
    ).toBe(DUSK_ID);
    expect(
      await resolveHeroPack({
        deps: () => {
          throw new Error("env");
        },
        registry: FUTURE,
        log,
      }),
    ).toBe(DUSK_ID);
    expect(log).toHaveBeenCalledTimes(2);
  });

  it("only the pack id reaches the client, never the scene ID or event data", async () => {
    const out = await resolveHeroPack({
      resolve: async () => state("home-office.desk.coding.morning.clear.v1"),
      deps: () => emptyCalendarDeps(),
      registry: FUTURE,
    });
    expect(out).toBe("desk-morning");
    expect(typeof out).toBe("string");
  });
});
