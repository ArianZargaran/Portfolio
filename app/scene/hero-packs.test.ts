import {
  FALLBACK_HERO_PACK,
  HERO_PACKS,
  heroPackById,
  heroPacksCanVary,
  pickHeroPack,
  type HeroPack,
} from "./hero-packs";
import { STILL_ALTS, STILL_SOURCES } from "./still";
import { TIMES, WEATHERS } from "./vocab";

/* Time of day (t1046s5717): the typed pack registry and its mapping. */

const DUSK_ID = "desk-coding-dusk-clear";
/** A pretend morning still-only pack, as a future registry entry would be. */
const MORNING: HeroPack = {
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
    alt: "Painted scene in the morning (test)",
  },
  motion: null,
  lock: "TEST",
};
const NOON_DESK_RAIN: HeroPack = {
  ...MORNING,
  id: "desk-coding-noon-rain",
  serves: { ...MORNING.serves, time: "noon", weather: "rain" },
};
const WITH_FUTURE = [...HERO_PACKS, MORNING, NOON_DESK_RAIN];

describe("hero pack registry", () => {
  it("holds exactly today's dusk pack, which is also the fallback", () => {
    expect(HERO_PACKS.map((p) => p.id)).toEqual([DUSK_ID]);
    expect(FALLBACK_HERO_PACK.id).toBe(DUSK_ID);
    expect(FALLBACK_HERO_PACK.motion).toBe("dusk");
  });

  it("the dusk pack is byte-for-byte the f957824 laptop still and alt", () => {
    const laptop = STILL_SOURCES.find((s) => s.breakpoint === "laptop")!;
    expect(FALLBACK_HERO_PACK.laptop.srcSet).toEqual([
      {
        src: "/scene/home-office.desk.coding.dusk.clear/laptop-960.webp",
        width: 960,
      },
      {
        src: "/scene/home-office.desk.coding.dusk.clear/laptop-1440.webp",
        width: 1440,
      },
    ]);
    expect(FALLBACK_HERO_PACK.laptop.srcSet).toBe(laptop.srcSet);
    expect(FALLBACK_HERO_PACK.laptop.alt).toBe(STILL_ALTS.laptop);
  });

  it("ids are unique and every pack has a laptop still at 1440 px", () => {
    for (const reg of [HERO_PACKS, WITH_FUTURE]) {
      expect(new Set(reg.map((p) => p.id)).size).toBe(reg.length);
      for (const p of reg) {
        expect(p.laptop.srcSet.at(-1)!.width).toBe(1440);
        expect(p.laptop.alt.length).toBeGreaterThan(10);
      }
    }
  });

  it("can only vary once a second pack exists", () => {
    expect(heroPacksCanVary()).toBe(false);
    expect(heroPacksCanVary(HERO_PACKS)).toBe(false);
    expect(heroPacksCanVary(WITH_FUTURE)).toBe(true);
  });
});

describe("pickHeroPack (scene ID -> pack)", () => {
  it("today: every phase x weather of every base/spot/activity shows dusk", () => {
    for (const t of TIMES)
      for (const w of WEATHERS)
        for (const scene of [
          "home-office.desk.coding",
          "home-office.window.thinking",
          "home-office.kitchen.eating",
          "home-office.desk.designing",
          "home-office.couch.resting",
          "office.desk.coding",
        ])
          expect(pickHeroPack(`${scene}.${t}.${w}.v1`).id).toBe(DUSK_ID);
  });

  it("the dusk default ID (v3.2) and any desk.coding dusk clear version map to dusk", () => {
    expect(pickHeroPack("home-office.desk.coding.dusk.clear.v3.2").id).toBe(
      DUSK_ID,
    );
    expect(
      pickHeroPack("home-office.desk.coding.dusk.clear.v9", WITH_FUTURE).id,
    ).toBe(DUSK_ID);
  });

  it("garbage, wildcards and missing IDs fall back to dusk", () => {
    for (const id of [
      undefined,
      null,
      "",
      "Lunch with Bob",
      "home-office.desk.coding.*.*.v1",
      "home-office.desk.coding.morning.*.v1",
      "home-office.dock.coding.morning.clear.v1x",
    ])
      expect(pickHeroPack(id, WITH_FUTURE).id).toBe(DUSK_ID);
  });

  it("a future pack is picked by base, spot, activity, time and weather", () => {
    for (const w of WEATHERS)
      expect(
        pickHeroPack(`home-office.desk.coding.morning.${w}.v1`, WITH_FUTURE),
      ).toBe(MORNING);
    expect(
      pickHeroPack("home-office.desk.coding.noon.rain.v1", WITH_FUTURE),
    ).toBe(NOON_DESK_RAIN);
    // Exact weather only: a rain-only pack doesn't paint a clear noon.
    expect(
      pickHeroPack("home-office.desk.coding.noon.clear.v1", WITH_FUTURE).id,
    ).toBe(DUSK_ID);
    // Same phase, other spot/activity: no substitution (review S2).
    expect(
      pickHeroPack("home-office.desk.designing.morning.clear.v1", WITH_FUTURE)
        .id,
    ).toBe(DUSK_ID);
    expect(
      pickHeroPack("home-office.kitchen.eating.noon.rain.v1", WITH_FUTURE).id,
    ).toBe(DUSK_ID);
    expect(
      pickHeroPack("office.desk.coding.morning.clear.v1", WITH_FUTURE).id,
    ).toBe(DUSK_ID);
  });

  it("first match wins, and the fallback is injectable", () => {
    const first = { ...MORNING, id: "first" };
    expect(
      pickHeroPack("home-office.desk.coding.morning.fog.v1", [first, MORNING])
        .id,
    ).toBe("first");
    expect(pickHeroPack("nope", [], MORNING)).toBe(MORNING);
  });
});

describe("heroPackById (client)", () => {
  it("known ids resolve; unknown, empty and missing ids give dusk", () => {
    expect(heroPackById(DUSK_ID)).toBe(FALLBACK_HERO_PACK);
    expect(heroPackById(MORNING.id, WITH_FUTURE)).toBe(MORNING);
    for (const id of [undefined, null, "", MORNING.id, "<script>"])
      expect(heroPackById(id).id).toBe(DUSK_ID);
  });
});
