import {
  FALLBACK_HERO_PACK,
  HERO_DESK_FALLBACK,
  HERO_PACKS,
  heroPackById,
  heroPacksCanVary,
  pickHeroPack,
  validateHeroRegistry,
  type HeroPack,
} from "./hero-packs";
import { STILL_ALTS, STILL_SOURCES, v12LaptopAlt } from "./still";
import { TIMES, WEATHERS, type TimeOfDay } from "./vocab";

/* Time of day (t1046s5717): the typed pack registry and its mapping.
   The real registry holds dusk + six still-only desk packs (t1051s5818 /
   t1051s5828). The synthetic-registry tests below start from the dusk pack
   alone (DUSK_ONLY), so they keep testing the mapping rules regardless of
   which real packs exist. */

const DUSK_ID = "desk-coding-dusk-clear";
const DUSK_ONLY: readonly HeroPack[] = [FALLBACK_HERO_PACK];
/** The real pack id per phase (dusk = the dusk pack, entry 0). */
const REAL: Record<TimeOfDay, string> = {
  dawn: "desk-coding-dawn-any",
  morning: "desk-coding-morning-any",
  noon: "desk-coding-noon-any",
  afternoon: "desk-coding-afternoon-any",
  "golden-hour": "desk-coding-golden-hour-any",
  dusk: DUSK_ID,
  night: "desk-coding-night-any",
};
/** A pretend morning still-only pack (synthetic registries only). */
const MORNING: HeroPack = {
  id: "test-desk-morning",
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
const WITH_FUTURE = [...DUSK_ONLY, MORNING, NOON_DESK_RAIN];

describe("hero pack registry", () => {
  it("holds dusk (the fallback) then the six desk packs in day order", () => {
    expect(HERO_PACKS.map((p) => p.id)).toEqual([
      DUSK_ID,
      "desk-coding-dawn-any",
      "desk-coding-morning-any",
      "desk-coding-noon-any",
      "desk-coding-afternoon-any",
      "desk-coding-golden-hour-any",
      "desk-coding-night-any",
    ]);
    expect(HERO_PACKS[0]).toBe(FALLBACK_HERO_PACK);
    expect(FALLBACK_HERO_PACK.id).toBe(DUSK_ID);
    expect(FALLBACK_HERO_PACK.motion).toBe("dusk");
  });

  it("each desk pack: desk/coding at its phase, any weather, still only, its own files and lock", () => {
    const lockName: Record<string, string> = {
      dawn: "DAWN",
      morning: "MORNING",
      noon: "MIDDAY",
      afternoon: "AFTERNOON",
      "golden-hour": "GOLDEN_HOUR",
      night: "NIGHT",
    };
    for (const p of HERO_PACKS.slice(1)) {
      const t = p.serves.time;
      expect(p.id).toBe(REAL[t]);
      expect(p.serves).toEqual({
        base: "home-office",
        spot: "desk",
        activity: "coding",
        time: t,
        weather: "*",
      });
      expect(p.motion).toBeNull();
      expect(p.laptop.srcSet).toEqual([
        {
          src: `/scene/home-office.desk.coding.${t}.clear/laptop-960.webp`,
          width: 960,
        },
        {
          src: `/scene/home-office.desk.coding.${t}.clear/laptop-1440.webp`,
          width: 1440,
        },
      ]);
      expect(p.lock).toBe(
        `LOCK_PAINTED_CHAR_TOD_${lockName[t]}_STILL (+ LOCK_ROOM_M2_V12)`,
      );
    }
  });

  it("every alt is the dusk description with only the phase, window and bat light changed", () => {
    // The dusk alt is still the exact f957824 string.
    expect(STILL_ALTS.laptop).toBe(
      "Painted scene at dusk: in his home office, Arian sits in a gaming chair at " +
        "his desk, headphones on, typing on a laptop beside a window onto trees in " +
        "pink evening light. On the desk: a navy tumbler, a phone on a stand and a " +
        "notebook. On the walls: a Queen concert poster, a framed, signed number 7 " +
        "jersey and a glowing bat-shaped light, above a cabinet of books, family " +
        "photos, figures and an X-Wing diorama.",
    );
    const alt = Object.fromEntries(
      HERO_PACKS.map((p) => [p.serves.time, p.laptop.alt]),
    );
    const trees = "a window onto trees in";
    expect(alt).toEqual({
      dawn: v12LaptopAlt("at dawn", `${trees} pale blue first light`),
      morning: v12LaptopAlt(
        "in the morning",
        `${trees} bright morning light`,
        "a",
      ),
      noon: v12LaptopAlt("at noon", `${trees} clear midday light`, "a"),
      afternoon: v12LaptopAlt(
        "in the afternoon",
        `${trees} warm afternoon light`,
        "a",
      ),
      "golden-hour": v12LaptopAlt(
        "at golden hour",
        `${trees} low golden sunlight`,
        "a",
      ),
      dusk: STILL_ALTS.laptop,
      night: v12LaptopAlt(
        "at night",
        "a dark window onto trees under a starry sky",
      ),
    });
    expect(new Set(Object.values(alt)).size).toBe(7);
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

  it("can only vary once a second pack exists (the real registry does)", () => {
    expect(heroPacksCanVary(DUSK_ONLY)).toBe(false);
    expect(heroPacksCanVary()).toBe(true);
    expect(heroPacksCanVary(HERO_PACKS)).toBe(true);
    expect(heroPacksCanVary(WITH_FUTURE)).toBe(true);
  });

  it("validateHeroRegistry(HERO_PACKS) finds no problem", () => {
    expect(validateHeroRegistry(HERO_PACKS)).toEqual([]);
  });
});

describe("pickHeroPack (scene ID -> pack)", () => {
  it("real registry: every phase x weather of the desk scene shows that phase's pack", () => {
    for (const t of TIMES)
      for (const w of WEATHERS)
        expect(pickHeroPack(`home-office.desk.coding.${t}.${w}.v1`).id).toBe(
          // dusk: only the dusk/clear pack exists, so a dusk in rain falls
          // back to it as well.
          REAL[t],
        );
  });

  it("real registry: scenes without art show that phase's desk pack (desk fallback)", () => {
    for (const t of TIMES)
      for (const w of WEATHERS)
        for (const scene of [
          "home-office.window.thinking",
          "home-office.kitchen.eating",
          "home-office.desk.designing",
          "home-office.couch.resting",
          "office.desk.coding",
          "car.seat.commuting",
        ])
          expect(pickHeroPack(`${scene}.${t}.${w}.v1`).id).toBe(REAL[t]);
  });

  it("real registry with HERO_DESK_FALLBACK = null: exact desk pack, else dusk", () => {
    for (const t of TIMES) {
      expect(
        pickHeroPack(
          `home-office.desk.coding.${t}.rain.v1`,
          HERO_PACKS,
          FALLBACK_HERO_PACK,
          null,
        ).id,
      ).toBe(REAL[t]);
      expect(
        pickHeroPack(
          `home-office.kitchen.eating.${t}.rain.v1`,
          HERO_PACKS,
          FALLBACK_HERO_PACK,
          null,
        ).id,
      ).toBe(DUSK_ID);
    }
  });

  it("golden-hour decoys: an afternoon pack never serves golden hour, and vice versa", () => {
    const golden = HERO_PACKS.find((p) => p.serves.time === "golden-hour")!;
    const afternoon = HERO_PACKS.find((p) => p.serves.time === "afternoon")!;
    const g = "home-office.desk.coding.golden-hour.clear.v1";
    const a = "home-office.desk.coding.afternoon.clear.v1";
    expect(pickHeroPack(g, [...DUSK_ONLY, afternoon]).id).toBe(DUSK_ID);
    expect(pickHeroPack(a, [...DUSK_ONLY, golden]).id).toBe(DUSK_ID);
    expect(pickHeroPack(g, [...DUSK_ONLY, afternoon, golden])).toBe(golden);
    expect(pickHeroPack(a, [...DUSK_ONLY, golden, afternoon])).toBe(afternoon);
    // Invalid spellings never reach a pack.
    for (const bad of ["golden_hour", "goldenhour"])
      expect(pickHeroPack(`home-office.desk.coding.${bad}.clear.v1`).id).toBe(
        DUSK_ID,
      );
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
    // Without the desk fallback (HERO_DESK_FALLBACK = null): no
    // substitution, another spot/activity/base shows dusk.
    for (const id of [
      "home-office.desk.designing.morning.clear.v1",
      "home-office.kitchen.eating.noon.rain.v1",
      "office.desk.coding.morning.clear.v1",
    ])
      expect(pickHeroPack(id, WITH_FUTURE, FALLBACK_HERO_PACK, null).id).toBe(
        DUSK_ID,
      );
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

describe("desk fallback (Ari card t1049s5736, option B)", () => {
  it("the policy is the home-office desk.coding pack of the same phase", () => {
    expect(HERO_DESK_FALLBACK).toEqual({
      base: "home-office",
      spot: "desk",
      activity: "coding",
    });
  });

  it("no art for the scene -> the desk pack of the scene's phase and weather", () => {
    for (const w of WEATHERS)
      for (const id of [
        `home-office.desk.designing.morning.${w}.v1`,
        `home-office.window.thinking.morning.${w}.v1`,
        `home-office.couch.resting.morning.${w}.v1`,
        `office.desk.coding.morning.${w}.v1`,
        `car.seat.commuting.morning.${w}.v2`,
      ])
        expect(pickHeroPack(id, WITH_FUTURE)).toBe(MORNING);
    // The scene's phase, not the clock: a kitchen noon in the rain gets the
    // rain noon desk pack; a clear one has no desk pack for its weather.
    expect(
      pickHeroPack("home-office.kitchen.eating.noon.rain.v1", WITH_FUTURE),
    ).toBe(NOON_DESK_RAIN);
    expect(
      pickHeroPack("home-office.kitchen.eating.noon.clear.v1", WITH_FUTURE).id,
    ).toBe(DUSK_ID);
  });

  it("no desk pack for that phase -> dusk; never another phase's desk pack", () => {
    for (const t of TIMES.filter((t) => t !== "morning" && t !== "noon"))
      for (const w of WEATHERS)
        expect(
          pickHeroPack(`home-office.couch.resting.${t}.${w}.v1`, WITH_FUTURE)
            .id,
        ).toBe(DUSK_ID);
  });

  it("the exact pack wins over the desk pack", () => {
    const kitchen: HeroPack = {
      ...MORNING,
      id: "kitchen-eating-morning",
      serves: { ...MORNING.serves, spot: "kitchen", activity: "eating" },
    };
    for (const reg of [
      [...WITH_FUTURE, kitchen],
      [...DUSK_ONLY, kitchen, MORNING],
    ])
      expect(
        pickHeroPack("home-office.kitchen.eating.morning.fog.v1", reg),
      ).toBe(kitchen);
  });

  describe("decoys one field off are never picked (review3 S1, N1)", () => {
    const scene = "home-office.kitchen.eating.morning.clear.v1";
    const decoy = (
      id: string,
      off: Partial<Pick<HeroPack["serves"], "base" | "spot" | "activity">>,
    ): HeroPack => ({ ...MORNING, id, serves: { ...MORNING.serves, ...off } });
    // Desk step: each differs from the real desk pack (MORNING,
    // home-office.desk.coding.morning.*) in exactly one field.
    const deskDecoys = [
      decoy("desk-decoy-spot", { spot: "window" }),
      decoy("desk-decoy-activity", { activity: "designing" }),
      decoy("desk-decoy-base", { base: "office" }),
    ];
    // Exact step: differs from the scene (home-office.kitchen.eating) in
    // exactly one field.
    const exactDecoys = [
      decoy("exact-decoy-spot", { spot: "couch", activity: "eating" }),
      decoy("exact-decoy-activity", { spot: "kitchen", activity: "resting" }),
      decoy("exact-decoy-base", {
        base: "office",
        spot: "kitchen",
        activity: "eating",
      }),
    ];

    it.each([...deskDecoys, ...exactDecoys].map((d) => [d.id, d] as const))(
      "%s: listed before the desk pack -> the desk pack; alone -> dusk",
      (_id, d) => {
        expect(pickHeroPack(scene, [...DUSK_ONLY, d, MORNING])).toBe(MORNING);
        expect(pickHeroPack(scene, [...DUSK_ONLY, d]).id).toBe(DUSK_ID);
      },
    );

    it("all decoys together, before the desk pack -> the desk pack", () => {
      const reg = [...DUSK_ONLY, ...deskDecoys, ...exactDecoys];
      expect(pickHeroPack(scene, [...reg, MORNING])).toBe(MORNING);
      expect(pickHeroPack(scene, reg).id).toBe(DUSK_ID);
    });
  });

  it("wildcards and unparseable IDs still go straight to dusk", () => {
    for (const id of [
      "home-office.kitchen.eating.morning.*.v1",
      "home-office.kitchen.eating.*.clear.v1",
      "Lunch with Bob",
    ])
      expect(pickHeroPack(id, WITH_FUTURE).id).toBe(DUSK_ID);
  });

  it("is injectable: another desk scene, or null to turn it off", () => {
    const reading: HeroPack = {
      ...MORNING,
      id: "bed-reading-morning",
      serves: { ...MORNING.serves, spot: "bed", activity: "reading" },
    };
    const reg = [...DUSK_ONLY, MORNING, reading];
    const id = "home-office.kitchen.eating.morning.clear.v1";
    expect(pickHeroPack(id, reg)).toBe(MORNING);
    expect(
      pickHeroPack(id, reg, FALLBACK_HERO_PACK, {
        base: "home-office",
        spot: "bed",
        activity: "reading",
      }),
    ).toBe(reading);
    expect(pickHeroPack(id, reg, FALLBACK_HERO_PACK, null).id).toBe(DUSK_ID);
  });
});

describe("heroPackById (client)", () => {
  it("known ids resolve; unknown, empty and missing ids give dusk", () => {
    expect(heroPackById(DUSK_ID)).toBe(FALLBACK_HERO_PACK);
    for (const p of HERO_PACKS) expect(heroPackById(p.id)).toBe(p);
    expect(heroPackById(MORNING.id, WITH_FUTURE)).toBe(MORNING);
    for (const id of [undefined, null, "", MORNING.id, "<script>"])
      expect(heroPackById(id).id).toBe(DUSK_ID);
  });
});
