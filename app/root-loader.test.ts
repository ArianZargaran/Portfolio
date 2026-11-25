/* Review S2-1 (feat/hero-tod): the root loader's output is part of every
   document (turbo-stream payload) and of /_root.data. With today's registry
   (dusk only) it must stay EXACTLY { features }, with no heroPack key at
   all, as on f957824. With a second pack it adds the server-picked pack id.
   No network: the dormant path builds no deps, and the active test injects
   them (sceneDepsFromEnv mocked) with a pinned clock. */
import { DEFAULT_FEATURES } from "~/features";
import type { HeroPack } from "~/scene/hero-packs";
import { NoCalendarProvider } from "~/server/calendar/mock";
import { zonedWallTimeToDate } from "~/server/time.server";

const h = vi.hoisted(() => ({ twoPacks: false }));

const MORNING: HeroPack = vi.hoisted(() => ({
  id: "desk-coding-morning-any",
  serves: {
    base: "home-office",
    spot: "desk",
    activity: "coding",
    time: "morning",
    weather: "*",
  },
  laptop: {
    srcSet: [{ src: "/scene/test.morning/laptop-1440.webp", width: 1440 }],
    alt: "Painted scene in the morning (test pack)",
  },
  motion: null,
  lock: "TEST",
}));

/* The registry the server module reads: today's, or today's + MORNING. */
vi.mock("~/scene/hero-packs", async (orig) => {
  const real = await orig<typeof import("~/scene/hero-packs")>();
  const two = [...real.HERO_PACKS, MORNING];
  const reg = () => (h.twoPacks ? two : real.HERO_PACKS);
  return {
    ...real,
    get HERO_PACKS() {
      return reg();
    },
    heroPacksCanVary: (r?: readonly HeroPack[]) =>
      real.heroPacksCanVary(r ?? reg()),
    pickHeroPack: (id: string, r?: readonly HeroPack[], f?: HeroPack) =>
      real.pickHeroPack(id, r ?? reg(), f),
  };
});

const deps = vi.hoisted(() => ({ built: 0 }));
vi.mock("~/server/scene-config.server", () => ({
  sceneDepsFromEnv: () => {
    deps.built++;
    return {
      calendar: new NoCalendarProvider(),
      weather: async () => "clear" as const,
      geocode: async () => null,
      log: () => undefined,
    };
  },
}));

const { loader } = await import("./root");

const noNet = () =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    throw new Error("network used in a test");
  });

afterEach(() => {
  h.twoPacks = false;
  deps.built = 0;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("root loader (hero pack, review S2-1)", () => {
  it("today's registry: exactly { features }, no heroPack key, no deps built", async () => {
    const fetchSpy = noNet();
    const out = await loader();
    expect(out).toStrictEqual({ features: DEFAULT_FEATURES });
    expect(Object.keys(out)).toEqual(["features"]);
    expect("heroPack" in out).toBe(false);
    expect(deps.built).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("two packs: adds the pack the server picked for the current phase", async () => {
    noNet();
    h.twoPacks = true;
    vi.useFakeTimers({ toFake: ["Date"] });
    // 9:00 CT on Nov 25 2026: morning; empty calendar -> desk.coding.morning.
    vi.setSystemTime(
      zonedWallTimeToDate(2026, 11, 25, 9, 0, 0, "America/Chicago"),
    );
    expect(await loader()).toStrictEqual({
      features: DEFAULT_FEATURES,
      heroPack: MORNING.id,
    });
    // 21:00 CT: night -> couch default, no pack -> the dusk pack id.
    vi.setSystemTime(
      zonedWallTimeToDate(2026, 11, 25, 21, 0, 0, "America/Chicago"),
    );
    expect(await loader()).toStrictEqual({
      features: DEFAULT_FEATURES,
      heroPack: "desk-coding-dusk-clear",
    });
    expect(deps.built).toBe(2);
  });
});
