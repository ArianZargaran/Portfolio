import { DEFAULT_FEATURES, readFeatures } from "./features";

describe("readFeatures", () => {
  it("defaults every flag to off except the rotation prefetch (on since 6 Dec 2026)", () => {
    expect(readFeatures({})).toEqual({
      skillsChat: false,
      heroPauseLink: false,
      heroRotationPrefetch: true,
      heroRotationNod: false,
      heroS5Phone: true,
    });
    expect(DEFAULT_FEATURES).toEqual(readFeatures({}));
  });
  it.each(["1", "true", "TRUE", "on", "yes", " 1 "])("treats %j as on", (v) => {
    expect(readFeatures({ FEATURE_SKILLS_CHAT: v }).skillsChat).toBe(true);
  });
  it.each(["", "0", "false", "off", "no", "maybe"])("treats %j as off", (v) => {
    expect(readFeatures({ FEATURE_SKILLS_CHAT: v }).skillsChat).toBe(false);
  });
});

describe("hero pause link (F5, pending Ari)", () => {
  it("is off by default; the F4 click-to-pause hint flag is gone", () => {
    expect(readFeatures({}).heroPauseLink).toBe(false);
    expect(readFeatures({ FEATURE_HERO_PAUSE_LINK: "on" }).heroPauseLink).toBe(
      true,
    );
    expect(
      Object.keys(readFeatures({ FEATURE_HERO_FREEZE_HINT: "1" })),
    ).not.toContain("heroFreezeHint");
  });
});

describe("hero rotation prefetch (on: Ari, 6 Dec 2026, so the S1b bounce plays)", () => {
  it("is on by default, also with the env unset or blank", () => {
    expect(DEFAULT_FEATURES.heroRotationPrefetch).toBe(true);
    expect(readFeatures({}).heroRotationPrefetch).toBe(true);
    expect(
      readFeatures({ FEATURE_HERO_ROTATION_PREFETCH: "" }).heroRotationPrefetch,
    ).toBe(true);
    expect(
      readFeatures({ FEATURE_HERO_ROTATION_PREFETCH: "1" })
        .heroRotationPrefetch,
    ).toBe(true);
  });
  it.each(["0", "false", "FALSE", "off", "no", " 0 "])(
    "FEATURE_HERO_ROTATION_PREFETCH=%j switches it off",
    (v) => {
      expect(
        readFeatures({ FEATURE_HERO_ROTATION_PREFETCH: v })
          .heroRotationPrefetch,
      ).toBe(false);
    },
  );
});

describe("hero rotation nod (review N1, pending Ari)", () => {
  it("is off by default and read from FEATURE_HERO_ROTATION_NOD", () => {
    expect(DEFAULT_FEATURES.heroRotationNod).toBe(false);
    expect(readFeatures({}).heroRotationNod).toBe(false);
    expect(
      readFeatures({ FEATURE_HERO_ROTATION_NOD: "1" }).heroRotationNod,
    ).toBe(true);
  });
});

describe("hero S5 phone check (on: locked by Ari t1109u, \"Option C is locked\")", () => {
  it("is on by default, also with the env unset or blank", () => {
    expect(DEFAULT_FEATURES.heroS5Phone).toBe(true);
    expect(readFeatures({}).heroS5Phone).toBe(true);
    expect(readFeatures({ FEATURE_HERO_S5_PHONE: "" }).heroS5Phone).toBe(true);
    expect(readFeatures({ FEATURE_HERO_S5_PHONE: "1" }).heroS5Phone).toBe(true);
    expect(readFeatures({ FEATURE_HERO_S5_PHONE: "true" }).heroS5Phone).toBe(
      true,
    );
  });
  it.each(["0", "false", "FALSE", "off", "no", " 0 "])(
    "FEATURE_HERO_S5_PHONE=%j is the kill switch: it switches the phone check off",
    (v) => {
      expect(readFeatures({ FEATURE_HERO_S5_PHONE: v }).heroS5Phone).toBe(
        false,
      );
    },
  );
  it("the kill switch touches no other flag", () => {
    expect(readFeatures({ FEATURE_HERO_S5_PHONE: "0" })).toEqual({
      ...readFeatures({}),
      heroS5Phone: false,
    });
  });
});
