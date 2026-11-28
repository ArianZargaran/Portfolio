/* Review S2-1 (feat/hero-tod): the root loader's output is part of every
   document (turbo-stream payload) and of /_root.data. With the real
   registry (dusk + six desk packs, t1051s5818 / t1051s5828) it carries the
   server-picked pack id at every phase, dusk included. With the dusk pack
   alone it stays EXACTLY { features }, with no heroPack key, as on f957824.
   No network: sceneDepsFromEnv is mocked and the clock is pinned. */
import { DEFAULT_FEATURES } from "~/features";
import type { HeroPack } from "~/scene/hero-packs";
import { NoCalendarProvider } from "~/server/calendar/mock";
import { zonedWallTimeToDate } from "~/server/time.server";

const h = vi.hoisted(() => ({ duskOnly: false }));

/* The registry the server module reads: the real one, or the dusk pack alone. */
vi.mock("~/scene/hero-packs", async (orig) => {
  const real = await orig<typeof import("~/scene/hero-packs")>();
  const duskOnly = [real.FALLBACK_HERO_PACK];
  const reg = () => (h.duskOnly ? duskOnly : real.HERO_PACKS);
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
  h.duskOnly = false;
  deps.built = 0;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const CHI = "America/Chicago";
/** One clock per phase on Nov 25 2026 (Dallas: golden 16:22, sunset 17:22). */
const PHASES: [string, number, number, string][] = [
  ["dawn", 7, 0, "desk-coding-dawn-any"],
  ["morning", 9, 0, "desk-coding-morning-any"],
  ["noon", 12, 30, "desk-coding-noon-any"],
  ["afternoon", 15, 0, "desk-coding-afternoon-any"],
  ["golden-hour", 16, 45, "desk-coding-golden-hour-any"],
  ["dusk", 17, 30, "desk-coding-dusk-clear"],
  ["night", 21, 0, "desk-coding-night-any"],
];

describe("root loader (hero pack, review S2-1)", () => {
  it("dusk pack alone: exactly { features }, no heroPack key, no deps built", async () => {
    const fetchSpy = noNet();
    h.duskOnly = true;
    const out = await loader();
    expect(out).toStrictEqual({ features: DEFAULT_FEATURES });
    expect(Object.keys(out)).toEqual(["features"]);
    expect("heroPack" in out).toBe(false);
    expect(deps.built).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(PHASES)(
    "real registry, %s (%i:%i CT, empty calendar): { features, heroPack: %s }",
    async (_phase, hh, mm, id) => {
      const fetchSpy = noNet();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(zonedWallTimeToDate(2026, 11, 25, hh, mm, 0, CHI));
      const out = await loader();
      expect(out).toStrictEqual({ features: DEFAULT_FEATURES, heroPack: id });
      expect(Object.keys(out)).toEqual(["features", "heroPack"]);
      expect(deps.built).toBe(1);
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );
});
