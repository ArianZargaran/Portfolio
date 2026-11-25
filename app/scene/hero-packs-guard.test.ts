import { existsSync, statSync } from "node:fs";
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

/** Laptop still budget per width, bytes (dusk today: 59,994 / 127,550). */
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
  it("today's registry is valid", () => {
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

  it("covers both dusk stills (960 and 1440 px)", () => {
    expect(
      HERO_PACKS.flatMap((p) => p.laptop.srcSet.map((s) => s.width)),
    ).toEqual([960, 1440]);
  });
});
