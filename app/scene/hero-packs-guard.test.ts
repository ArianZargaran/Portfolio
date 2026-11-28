import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import {
  FALLBACK_HERO_PACK,
  HERO_PACKS,
  validateHeroRegistry,
  type HeroPack,
  type HeroPackRegistry,
} from "./hero-packs";

/* Review N4 (feat/hero-tod): registry invariants and the still files.
   - Only the dusk pack (its still) may use the dusk motion: a future pack
     with motion "dusk" would lay the dusk character over another painting.
     Enforced by the HeroPackRegistry type and validateHeroRegistry().
   - Every pack's laptop still files exist under public/ and fit the still
     budget. There was no still budget before (check:media covers clips
     only); this one is documented in docs/hero-player.md "Time of day". */

/** Laptop still budget per width, bytes (dusk: 59,994 / 127,550; the six
    desk stills peak at 67,724 / 134,434). */
const LAPTOP_STILL_BUDGET: Record<number, number> = {
  960: 80_000,
  1440: 160_000,
};

const PUBLIC = path.resolve(__dirname, "../../public");

const still = (id: string, motion: HeroPack["motion"] = null): HeroPack => ({
  id,
  serves: {
    base: "home-office",
    spot: "desk",
    activity: "coding",
    time: "morning",
    weather: "*",
  },
  laptop: {
    srcSet: [
      { src: `/scene/${id}/laptop-960.webp`, width: 960 },
      { src: `/scene/${id}/laptop-1440.webp`, width: 1440 },
    ],
    alt: `Painted scene (${id})`,
  },
  motion,
  lock: "TEST",
});

describe("hero pack registry guard (review N4)", () => {
  it("the registry (dusk + six desk packs) is valid", () => {
    expect(validateHeroRegistry(HERO_PACKS)).toEqual([]);
  });

  it("a valid future still-only pack passes", () => {
    expect(validateHeroRegistry([...HERO_PACKS, still("m")])).toEqual([]);
  });

  it('rejects motion "dusk" on any pack whose still is not the dusk still', () => {
    expect(validateHeroRegistry([...HERO_PACKS, still("m", "dusk")])).toEqual([
      'm: motion "dusk" over a non-dusk still',
    ]);
    // Even the dusk id with another still.
    const swapped = {
      ...FALLBACK_HERO_PACK,
      laptop: still("x").laptop,
    } as HeroPack;
    expect(validateHeroRegistry([swapped], swapped)).toContain(
      `${FALLBACK_HERO_PACK.id}: motion "dusk" over a non-dusk still`,
    );
  });

  it("rejects duplicate ids, a moved fallback and malformed stills", () => {
    expect(
      validateHeroRegistry([...HERO_PACKS, still("a"), still("a")]),
    ).toEqual(["duplicate pack ids"]);
    expect(validateHeroRegistry([still("a"), ...HERO_PACKS])).toEqual([
      "the fallback must be entry 0",
    ]);
    const bad: HeroPack = {
      ...still("b"),
      laptop: {
        srcSet: [
          { src: "/scene/b/laptop-1440.webp", width: 1440 },
          { src: "https://cdn.example/b.png", width: 960 },
        ],
        alt: " ",
      },
    };
    expect(validateHeroRegistry([...HERO_PACKS, bad])).toEqual([
      "b: srcSet must end at 1440 px",
      "b: srcSet widths must ascend",
      "b: https://cdn.example/b.png is not a /scene/<dir>/<file>.webp still",
      "b: empty alt",
    ]);
  });

  it("rejects a pack without a 960 px still (review2 N2)", () => {
    const only1440: HeroPack = {
      ...still("c"),
      laptop: {
        srcSet: [{ src: "/scene/c/laptop-1440.webp", width: 1440 }],
        alt: "Painted scene (c)",
      },
    };
    expect(validateHeroRegistry([...HERO_PACKS, only1440])).toEqual([
      "c: srcSet needs a 960 px still",
    ]);
  });

  it("the type admits motion only on the dusk entry (compile-time)", () => {
    // Entry 0 is HERO_PACKS[0] (typed as DUSK), so the only possible error
    // is the second entry's motion: weakening StillOnlyHeroPack to HeroPack
    // makes this @ts-expect-error unused and fails tsc (review2 N1).
    // @ts-expect-error a second pack may not use the dusk motion
    const bad: HeroPackRegistry = [HERO_PACKS[0], still("m", "dusk")];
    const ok: HeroPackRegistry = [
      HERO_PACKS[0],
      { ...still("m"), motion: null },
    ];
    expect(bad.length + ok.length).toBe(4);
  });
});

describe("every pack's laptop still files exist and fit the budget", () => {
  for (const p of HERO_PACKS)
    for (const { src, width } of p.laptop.srcSet)
      it(`${p.id}: ${src}`, () => {
        const file = path.join(PUBLIC, src);
        expect(existsSync(file) ? file : `missing ${file}`).toBe(file);
        const cap = LAPTOP_STILL_BUDGET[width];
        expect(cap).toBeGreaterThan(0); // a budget exists for this width
        expect(statSync(file).size).toBeLessThanOrEqual(cap);
        expect(statSync(file).size).toBeGreaterThan(1_000);
      });

  it("covers 14 stills: 960 and 1440 px for each of the seven packs", () => {
    expect(
      HERO_PACKS.flatMap((p) => p.laptop.srcSet.map((s) => s.width)),
    ).toEqual(Array.from({ length: 7 }, () => [960, 1440]).flat());
  });
});

/* The six desk stills are copied byte for byte from their lock records
   (LOCK_PAINTED_CHAR_TOD_*_STILL; handoff v3 sha table). A re-encode,
   resize or metadata strip changes the hash and fails here. */
const LOCKED_SHA256: Record<string, string> = {
  "home-office.desk.coding.dawn.clear/laptop-1440.webp":
    "b792418d69d441a26d826095d9e9975764c3caddd0b2a42e50c7083d825cf527",
  "home-office.desk.coding.dawn.clear/laptop-960.webp":
    "76ff84ee1ade40eefd63621043ba0d30fd60508ee0ff93fd223ceff38fcefd2f",
  "home-office.desk.coding.morning.clear/laptop-1440.webp":
    "41381d45729279c5b22e5fe57eedd618f23d5d1b1795b40d178f24b4511c8f91",
  "home-office.desk.coding.morning.clear/laptop-960.webp":
    "b5fe86b9d53a3c8cbb4495fc7fa16022f796d2366bc2bd70c72790846883ee9b",
  "home-office.desk.coding.noon.clear/laptop-1440.webp":
    "072a37616b40d43f9f1b3eceb919794adcef24874c7bea681587d5049f781c71",
  "home-office.desk.coding.noon.clear/laptop-960.webp":
    "2126fe1d47a9cea4465ab4b8c4d1831e78aa72d910edf4fdd42d29b5ce2423fe",
  "home-office.desk.coding.afternoon.clear/laptop-1440.webp":
    "cccf4869bc934e2f09ddeb7171b879b6a586b09ffbc41e731650969d87e39fca",
  "home-office.desk.coding.afternoon.clear/laptop-960.webp":
    "5e9dbcdb0101685d321e323c433a2653095bc61625fedd211437a6b27e55aef1",
  "home-office.desk.coding.golden-hour.clear/laptop-1440.webp":
    "816f96c39fcddd7dab0eba7548761fb2baaff02374a3b80a445e6d7c27245998",
  "home-office.desk.coding.golden-hour.clear/laptop-960.webp":
    "32453c1eace8e8a7b9223d1205d4ea8ecbb4c606c3afdf680f4bbc45f6fac7e7",
  "home-office.desk.coding.night.clear/laptop-1440.webp":
    "a1bfeb501522849a29a9ea77a14a26b005cdecff9c47437dac3fe66c6e730225",
  "home-office.desk.coding.night.clear/laptop-960.webp":
    "134341ba3d3238e76c5e205337b1ea64082258b52f6c1147e7665052f243e0a2",
};

describe("the six desk stills are the locked bytes (sha256)", () => {
  it("the registry's non-dusk stills are exactly these 12 files", () => {
    expect(
      HERO_PACKS.slice(1)
        .flatMap((p) =>
          p.laptop.srcSet.map((s) => s.src.replace("/scene/", "")),
        )
        .sort(),
    ).toEqual(Object.keys(LOCKED_SHA256).sort());
  });

  it.each(Object.entries(LOCKED_SHA256))("%s", (rel, sha) => {
    const bytes = readFileSync(path.join(PUBLIC, "scene", rel));
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(sha);
  });
});
