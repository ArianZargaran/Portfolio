import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import {
  FALLBACK_HERO_PACK,
  HERO_PACKS,
  validateHeroRegistry,
  type HeroPack,
} from "./hero-packs";

/* Review N4 (feat/hero-tod): registry invariants and the still files.
   - A pack's motion is its own phase's (or null, still only): the dusk
     character may never lie over another painting, nor any phase's clips
     over another phase's still. Enforced by validateHeroRegistry().
   - Every pack's laptop still files exist under public/ and fit the still
     budget. There was no still budget before (check:media covers clips
     only); this one is documented in docs/hero-player.md "Time of day". */

/** Laptop still budget per width, bytes (dusk: 59,994 / 127,550; the six
    desk stills peak at 64,302 / 134,172). */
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

  it("a pack's motion is its own phase, or null (runtime, compile-time-free)", () => {
    // still("m") serves "morning".
    expect(
      validateHeroRegistry([...HERO_PACKS, still("m", "morning")]),
    ).toEqual([]);
    expect(validateHeroRegistry([...HERO_PACKS, still("m", "noon")])).toEqual([
      'm: motion "noon" over a morning still',
    ]);
    expect(validateHeroRegistry([...HERO_PACKS, still("m", "night")])).toEqual([
      'm: motion "night" over a morning still',
    ]);
  });

  it("every non-dusk pack plays its own phase's motion", () => {
    expect(
      HERO_PACKS.map((p) => [p.serves.time, p.motion]).filter(
        ([time, motion]) => time !== motion,
      ),
    ).toEqual([]);
    expect(HERO_PACKS.map((p) => p.motion)).toEqual([
      "dusk",
      "dawn",
      "morning",
      "noon",
      "afternoon",
      "golden-hour",
      "night",
    ]);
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

/* The six desk stills are the v4 stills (Ari t1121u): made from
   tod_motion_render_v4_full6/poster_<phase>_typing_f036_v4.png, the typing
   frame the phase's clips are baked from, so the still and the clip edge
   match with no seam (1440x900 and a Lanczos 960x600, WebP q86 method 6, the
   recipe that reproduces the earlier stills' sizes). These are the sha256 of
   the shipped files; a re-encode, resize or metadata strip changes the hash
   and fails here. (The earlier lock-record stills were replaced: night
   because the v4 night plate changed, the day phases for the tanned skin.) */
const LOCKED_SHA256: Record<string, string> = {
  "home-office.desk.coding.dawn.clear/laptop-1440.webp":
    "093e8a9e96e4b799e2d3cfdb051cea0b1e5fd73b7c41ac7a2ebf8323f2a76c36",
  "home-office.desk.coding.dawn.clear/laptop-960.webp":
    "a70e1c22277c482c794e01971e33725a004a03bd91655d15c1cc3c72966ca362",
  "home-office.desk.coding.morning.clear/laptop-1440.webp":
    "4d89689d36a4c6853314112a17bd8b42a45f01d26398d5faafc622788ad31707",
  "home-office.desk.coding.morning.clear/laptop-960.webp":
    "0866b764a77c04c1d0656c03de48df6bf0a811c57092d1229b74271db938968e",
  "home-office.desk.coding.noon.clear/laptop-1440.webp":
    "1c3629584eeaf2a9e0b4aca13490b401841607b16738603ebb784295775205b1",
  "home-office.desk.coding.noon.clear/laptop-960.webp":
    "0b6d861ba7461c45c93e8d1a40ce26eb5b46ac61d5d8ffc8f33bfdd24c7a2ae7",
  "home-office.desk.coding.afternoon.clear/laptop-1440.webp":
    "8567c95189fbba192fdde40282dea309108789fb9214eb0a18b6f51c78707c08",
  "home-office.desk.coding.afternoon.clear/laptop-960.webp":
    "28a35dc719f012d7097a46b046875c3213346281e6bae1a1f1ce013ddaf0c53b",
  "home-office.desk.coding.golden-hour.clear/laptop-1440.webp":
    "cb601d4da86bf72ae87b559f29448b17b2c989743b38ce8cbfb795bb913c5b98",
  "home-office.desk.coding.golden-hour.clear/laptop-960.webp":
    "7b648b178e3b3ef256ceda2e3ee01d6f2dd15e3bcc1fd89df7892088d7da164b",
  "home-office.desk.coding.night.clear/laptop-1440.webp":
    "d3994a01da309d3dfa302ee3adb6ced5ee2126143abb8d6515a679f66e006d31",
  "home-office.desk.coding.night.clear/laptop-960.webp":
    "47000c0601023565d33322c13a4c78c94b1ead2d207503e6977020e7503627c4",
};

describe("the six desk stills are the v4 stills (sha256)", () => {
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
