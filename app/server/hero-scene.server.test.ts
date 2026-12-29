import {
  FALLBACK_HERO_PACK,
  HERO_PACKS,
  heroPacksCanVary,
  type HeroPack,
} from "~/scene/hero-packs";
import type { TimeOfDay } from "~/scene/vocab";

import { MockCalendarProvider, NoCalendarProvider } from "./calendar/mock";
import {
  HERO_RESOLVE_BUDGET_MS,
  HERO_WEATHER_MARGIN_MS,
  heroNeedsWeather,
  resolveHeroPack,
  resolveHeroScene,
} from "./hero-scene.server";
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

/** One clock time per phase on Nov 25 2026 (Dallas sun: 07:06 / 17:22, so
    golden hour 16:22-17:22, dusk 17:22-18:07, night from 18:07). */
const PHASE_TIMES: [TimeOfDay, number, number][] = [
  ["dawn", 7, 0],
  ["morning", 9, 0],
  ["noon", 12, 30],
  ["afternoon", 15, 0],
  ["golden-hour", 16, 45],
  ["dusk", 17, 30],
  ["night", 21, 0],
];

const DUSK_ID = "desk-coding-dusk-clear";
/** The dusk pack alone: the registry before the six desk packs shipped.
    Synthetic registries start from it so they test the rules, not the art. */
const DUSK_ONLY: readonly HeroPack[] = [FALLBACK_HERO_PACK];
/** The real pack per phase (t1051s5818 / t1051s5828). */
const REAL: Record<TimeOfDay, string> = {
  dawn: "desk-coding-dawn-any",
  morning: "desk-coding-morning-any",
  noon: "desk-coding-noon-any",
  afternoon: "desk-coding-afternoon-any",
  "golden-hour": "desk-coding-golden-hour-any",
  dusk: DUSK_ID,
  night: "desk-coding-night-any",
};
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
/** The dusk pack plus test desk packs for morning, noon and night. */
const FUTURE = [
  ...DUSK_ONLY,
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

describe("resolveHeroPack: dormant with the dusk pack alone", () => {
  it("never calls resolveScene, never builds deps, never reads the clock", async () => {
    const fetchSpy = noNet();
    const resolve = vi.fn();
    const deps = vi.fn();
    const now = vi.fn(() => at(9));
    expect(
      await resolveHeroPack({ resolve, deps, now, registry: DUSK_ONLY }),
    ).toBeUndefined();
    expect(resolve).not.toHaveBeenCalled();
    expect(deps).not.toHaveBeenCalled();
    expect(now).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("the real registry (seven packs) is active", () => {
    expect(heroPacksCanVary(HERO_PACKS)).toBe(true);
    expect(heroPacksCanVary()).toBe(true);
  });
});

describe("what an empty calendar resolves to (docs/hero-player.md)", () => {
  it.each(PHASE_TIMES)(
    "%s (%i:%i CT): scene ID per DEFAULT_SCENES; hero = that phase's pack",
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
        "golden-hour": "home-office.desk.coding.golden-hour.rain.v1",
        // The dusk default follows live weather (Ari t1172s7044).
        dusk: "home-office.desk.coding.dusk.rain.v3.2",
        night: "home-office.couch.resting.night.rain.v1",
      };
      expect(state).toMatchObject({
        sceneId: expected[phase],
        time: phase,
        source: "default",
      });
      // The real registry: morning and golden-hour are exact packs; dawn,
      // noon, afternoon and night come through the desk fallback; dusk is
      // the dusk pack.
      expect(await resolveHeroPack({ now: () => now, deps: () => d })).toBe(
        REAL[phase],
      );
      // Forced through with the dusk pack alone: dusk.
      expect(
        await resolveHeroPack({
          now: () => now,
          deps: () => d,
          registry: [...DUSK_ONLY, pack("unused", "bed", "resting", "dawn")],
        }),
      ).toBe(DUSK_ID);
    },
  );

  it("with desk packs for morning, noon and night, an empty calendar shows them at their phase (desk fallback, t1049s5736)", async () => {
    noNet();
    const got: Record<string, string | undefined> = {};
    for (const [phase, h, mi] of PHASE_TIMES)
      got[phase] = await resolveHeroPack({
        now: () => at(h, mi),
        deps: () => emptyCalendarDeps(),
        registry: FUTURE,
      });
    expect(got).toEqual({
      dawn: DUSK_ID, // window.thinking, and no dawn desk pack
      morning: "desk-morning", // desk.coding.morning: exact
      noon: "desk-noon", // kitchen.eating: no art -> noon desk (was dusk, S2)
      afternoon: DUSK_ID, // desk.designing, and no afternoon desk pack
      "golden-hour": DUSK_ID, // desk.coding.golden-hour, and no such pack here
      dusk: DUSK_ID,
      night: "desk-night", // couch.resting: no art -> night desk (was dusk, S2)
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

describe("real registry: calendar events (golden hour, t1051s5828)", () => {
  const eventAt = (summary: string) => ({
    ...emptyCalendarDeps(),
    calendar: new MockCalendarProvider([
      { summary, start: at(0), end: at(23, 59) },
    ]),
  });

  it("an explicit golden-hour event shows the golden-hour pack at any clock time", async () => {
    noNet();
    for (const [h, mi] of [
      [9, 0],
      [21, 0],
    ] as const)
      expect(
        await resolveHeroPack({
          now: () => at(h, mi),
          deps: () => eventAt("home-office.desk.coding.golden-hour.rain.v1"),
        }),
      ).toBe(REAL["golden-hour"]);
  });

  it("a * event follows the clock into golden hour; a misspelt one is skipped", async () => {
    noNet();
    expect(
      await resolveHeroPack({
        now: () => at(16, 45),
        deps: () => eventAt("home-office.couch.resting.*.*.v1"),
      }),
    ).toBe(REAL["golden-hour"]);
    // golden_hour is not a time: the event is skipped and the 09:00 default
    // (morning) is shown.
    expect(
      await resolveHeroPack({
        now: () => at(9, 0),
        deps: () => eventAt("home-office.desk.coding.golden_hour.rain.v1"),
      }),
    ).toBe(REAL.morning);
  });
});

describe("desk fallback per phase (Ari card t1049s5736, option B)", () => {
  /** A test desk pack for every phase; dusk's is DUSK itself (entry 0). */
  const DESK: Record<TimeOfDay, string> = {
    dawn: "test-desk-dawn",
    morning: "test-desk-morning",
    noon: "test-desk-noon",
    afternoon: "test-desk-afternoon",
    "golden-hour": "test-desk-golden-hour",
    dusk: DUSK_ID,
    night: "test-desk-night",
  };
  const deskPacks = (except?: TimeOfDay) =>
    PHASE_TIMES.filter(([t]) => t !== "dusk" && t !== except).map(([t]) =>
      pack(DESK[t], "desk", "coding", t),
    );
  const resolveAt = (
    h: number,
    mi: number,
    registry: readonly HeroPack[],
    deps: SceneDeps = emptyCalendarDeps(),
  ) => resolveHeroPack({ now: () => at(h, mi), deps: () => deps, registry });
  /** An all-day calendar event naming `summary`. */
  const eventDeps = (summary: string) => ({
    ...emptyCalendarDeps(),
    calendar: new MockCalendarProvider([
      { summary, start: at(0), end: at(23, 59) },
    ]),
  });
  /** Scenes with no art at any phase (kitchen, couch, window, office, car). */
  const NO_ART = [
    "home-office.kitchen.eating",
    "home-office.couch.resting",
    "home-office.window.thinking",
    "office.desk.coding",
    "car.seat.commuting",
  ];

  it.each(PHASE_TIMES)(
    "%s (%i:%i CT), empty calendar: that phase's desk pack; dusk without one",
    async (phase, h, mi) => {
      noNet();
      expect(await resolveAt(h, mi, [...DUSK_ONLY, ...deskPacks()])).toBe(
        DESK[phase],
      );
      // Without this phase's desk pack (the others present): dusk.
      expect(await resolveAt(h, mi, [...DUSK_ONLY, ...deskPacks(phase)])).toBe(
        DUSK_ID,
      );
    },
  );

  it.each(PHASE_TIMES)(
    "%s (%i:%i CT), an event naming a no-art scene: that phase's desk pack; dusk without one",
    async (phase, h, mi) => {
      noNet();
      for (const scene of NO_ART) {
        // "*" time follows the clock; weather is live (clear here).
        const d = eventDeps(`${scene}.*.*.v1`);
        const state = await resolveScene(at(h, mi), d);
        // The API still reports the real scene; only the hero differs.
        expect(state).toMatchObject({
          sceneId: `${scene}.${phase}.clear.v1`,
          source: "calendar",
        });
        expect(await resolveAt(h, mi, [...DUSK_ONLY, ...deskPacks()], d)).toBe(
          DESK[phase],
        );
        expect(
          await resolveAt(h, mi, [...DUSK_ONLY, ...deskPacks(phase)], d),
        ).toBe(DUSK_ID);
      }
    },
  );

  it("an event's own phase picks the desk pack, not the clock", async () => {
    noNet();
    const d = eventDeps("home-office.couch.resting.night.rain.v1");
    expect(await resolveAt(9, 0, [...DUSK_ONLY, ...deskPacks()], d)).toBe(
      "test-desk-night",
    );
  });

  it("a painted exact scene wins over the desk pack", async () => {
    noNet();
    const kitchenNoon = pack("test-kitchen-noon", "kitchen", "eating", "noon");
    expect(
      await resolveAt(12, 30, [...DUSK_ONLY, ...deskPacks(), kitchenNoon]),
    ).toBe("test-kitchen-noon");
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
    // The same deps, except the weather lookup (no pack but dusk depends on
    // the weather; it only feeds the cloudy/rain overlay, so it is wrapped
    // in a latency cut-off, not skipped).
    const built = deps.mock.results[0].value as SceneDeps;
    expect(resolve).toHaveBeenCalledWith(at(9), {
      ...built,
      weather: expect.any(Function),
    });
    const passed = (resolve.mock.calls[0] as unknown[])[1] as SceneDeps;
    expect(passed.weather).not.toBe(built.weather);
    expect(await passed.weather(DALLAS)).toBe("clear");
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

describe("review S2-2: the hero's latency budget on the document request", () => {
  const slow = <T>(ms: number, v: T) =>
    new Promise<T>((done) => setTimeout(() => done(v), ms));
  const rainNoon: HeroPack = {
    ...pack("test-desk-noon-rain", "desk", "coding", "noon"),
    serves: { ...pack("x", "desk", "coding", "noon").serves, weather: "rain" },
  };

  it("heroNeedsWeather: only a non-fallback pack with a specific weather", () => {
    expect(heroNeedsWeather(HERO_PACKS)).toBe(false); // dusk is clear, but the fallback
    expect(heroNeedsWeather(DUSK_ONLY)).toBe(false);
    expect(heroNeedsWeather(FUTURE)).toBe(false);
    expect(heroNeedsWeather([...HERO_PACKS, rainNoon])).toBe(true);
  });

  it("the real registry still looks the weather up (it feeds the overlay), but a slow weather can't delay the hero: pack kept, weather clear", async () => {
    noNet();
    const d = emptyCalendarDeps(() => new Promise(() => undefined)); // never answers
    const t0 = performance.now();
    expect(
      await resolveHeroScene({
        now: () => at(9),
        deps: () => d,
        budgetMs: 300,
        env: {},
      }),
    ).toEqual({ pack: REAL.morning, weather: "clear" });
    const took = performance.now() - t0;
    // cut off HERO_WEATHER_MARGIN_MS before the budget, never after it
    expect(took).toBeLessThan(300);
    expect(took).toBeGreaterThanOrEqual(300 - HERO_WEATHER_MARGIN_MS - 80);
    expect(d.weather).toHaveBeenCalledTimes(1);
  });

  it("a prompt weather is returned with the pack (the pack never depends on it)", async () => {
    noNet();
    for (const w of ["cloudy", "rain", "storm"] as const) {
      const d = emptyCalendarDeps(async () => w);
      expect(
        await resolveHeroScene({ now: () => at(9), deps: () => d, env: {} }),
      ).toEqual({ pack: REAL.morning, weather: w });
    }
  });

  it("a failing weather lookup is clear weather and the pack is kept", async () => {
    noNet();
    const d = emptyCalendarDeps(async () => {
      throw new Error("open-meteo down");
    });
    expect(
      await resolveHeroScene({ now: () => at(12, 30), deps: () => d, env: {} }),
    ).toEqual({ pack: REAL.noon, weather: "clear" });
  });

  it("dusk follows live weather like the other phases; the dusk pack is kept (Ari t1172s7044)", async () => {
    noNet();
    for (const w of ["clear", "cloudy", "rain", "storm", "snow", "fog"] as const) {
      const d = emptyCalendarDeps(async () => w);
      expect(
        await resolveHeroScene({ now: () => at(17, 30), deps: () => d, env: {} }),
      ).toEqual({ pack: DUSK_ID, weather: w });
    }
  });

  it("dusk with a failing weather lookup -> dusk pack, clear weather", async () => {
    noNet();
    const d = emptyCalendarDeps(async () => {
      throw new Error("open-meteo down");
    });
    expect(
      await resolveHeroScene({ now: () => at(17, 30), deps: () => d, env: {} }),
    ).toEqual({ pack: DUSK_ID, weather: "clear" });
  });

  it("HERO_WEATHER_PIN (test/e2e only) forces the weather; an unknown value is ignored", async () => {
    noNet();
    const d = emptyCalendarDeps(async () => "clear");
    const at9 = { now: () => at(9), deps: () => d };
    expect(
      (await resolveHeroScene({ ...at9, env: { HERO_WEATHER_PIN: "rain" } }))
        .weather,
    ).toBe("rain");
    expect(
      (await resolveHeroScene({ ...at9, env: { HERO_WEATHER_PIN: "hail" } }))
        .weather,
    ).toBe("clear");
    // dormant registry (dusk alone): still no resolve, the pin still applies
    expect(
      await resolveHeroScene({
        registry: DUSK_ONLY,
        env: { HERO_WEATHER_PIN: "cloudy" },
      }),
    ).toEqual({ pack: undefined, weather: "cloudy" });
    expect(await resolveHeroScene({ registry: DUSK_ONLY, env: {} })).toEqual({
      pack: undefined,
      weather: "clear",
    });
  });

  it("a weather-specific pack turns the lookup back on (and is picked)", async () => {
    noNet();
    const d = emptyCalendarDeps(async () => "rain");
    expect(
      await resolveHeroPack({
        now: () => at(12, 30),
        deps: () => d,
        registry: [...DUSK_ONLY, rainNoon],
      }),
    ).toBe("test-desk-noon-rain");
    expect(d.weather).toHaveBeenCalledTimes(1);
  });

  it("/api/scene-state (resolveScene) still uses the real weather", async () => {
    noNet();
    const d = emptyCalendarDeps(async () => "rain");
    expect((await resolveScene(at(9), d)).weather).toBe("rain");
    expect(d.weather).toHaveBeenCalledTimes(1);
  });

  it("a never-resolving calendar -> dusk within the budget (+ slack), real timers", async () => {
    noNet();
    const log = vi.fn();
    const d = {
      ...emptyCalendarDeps(),
      calendar: {
        name: "mock" as const,
        eventsAt: () => new Promise<never>(() => undefined),
      },
    };
    const t0 = performance.now();
    expect(
      await resolveHeroPack({
        now: () => at(9),
        deps: () => d,
        budgetMs: 60,
        log,
      }),
    ).toBe(DUSK_ID);
    const took = performance.now() - t0;
    expect(took).toBeGreaterThanOrEqual(55);
    expect(took).toBeLessThan(60 + 250);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/took > 60 ms/));
  });

  it("a calendar inside the budget shows the phase's pack, not dusk", async () => {
    noNet();
    const d = {
      ...emptyCalendarDeps(),
      calendar: {
        name: "mock" as const,
        eventsAt: () =>
          slow(30, [] as Awaited<ReturnType<NoCalendarProvider["eventsAt"]>>),
      },
    };
    expect(
      await resolveHeroPack({
        now: () => at(21),
        deps: () => d,
        budgetMs: 400,
      }),
    ).toBe(REAL.night);
  });

  it(`the default budget stays ${HERO_RESOLVE_BUDGET_MS} ms and dusk on timeout`, () => {
    expect(HERO_RESOLVE_BUDGET_MS).toBe(400);
  });
});
