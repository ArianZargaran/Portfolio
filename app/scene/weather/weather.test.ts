import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { TIMES, WEATHERS } from "~/scene/vocab";

import {
  WX_PERIOD_S,
  hasSunMap,
  roomGrade,
  skyPalette,
  WX_BASE,
  WX_STATIC_T,
  WX_FPS,
} from "./weather";
import { weatherAssetUrls } from "./weather-engine";
import { isStorm, weatherKind } from "./weather-kind";
import {
  beadSparkle,
  buildRainLayout,
  cloudShift,
  lightning,
  RIVULET_PERIODS,
  rivuletPos,
  SPARKLE_PERIODS,
  streakPos,
} from "./weather-motion";

describe("weatherKind: which overlay a resolved weather gets", () => {
  it("clear (and the unpainted snow / fog / unknown) gets no overlay", () => {
    for (const w of ["clear", "snow", "fog", null, undefined] as const)
      expect(weatherKind(w)).toBeNull();
  });
  it("cloudy -> cloudy; rain and storm -> rain (storm is the heavier rain)", () => {
    expect(weatherKind("cloudy")).toBe("cloudy");
    expect(weatherKind("rain")).toBe("rain");
    expect(weatherKind("storm")).toBe("rain");
    expect(isStorm("storm")).toBe(true);
    expect(isStorm("rain")).toBe(false);
    expect(isStorm(undefined)).toBe(false);
  });
  it("every vocabulary weather maps without throwing", () => {
    for (const w of WEATHERS) expect(() => weatherKind(w)).not.toThrow();
  });
});

describe("weather assets: only what a phase and kind need", () => {
  const publicDir = resolve(__dirname, "../../../public");
  const exists = (url: string) => existsSync(resolve(publicDir, "." + url));

  it("every URL the engine can request exists in public/weather, for all 7 phases and both kinds", () => {
    for (const phase of TIMES)
      for (const kind of ["cloudy", "rain"] as const)
        for (const url of Object.values(weatherAssetUrls(phase, kind))) {
          expect(url.startsWith(WX_BASE + "/")).toBe(true);
          expect(exists(url)).toBe(true);
        }
  });
  it("the drop sprites load for rain only", () => {
    expect(weatherAssetUrls("noon", "cloudy").drops).toBeUndefined();
    expect(weatherAssetUrls("noon", "rain").drops).toBe(
      WX_BASE + "/drops.webp",
    );
  });
  it("night has no sun-patch map; every other phase loads its own", () => {
    expect(hasSunMap("night")).toBe(false);
    expect(weatherAssetUrls("night", "rain").sun).toBeUndefined();
    for (const phase of TIMES.filter((p) => p !== "night"))
      expect(weatherAssetUrls(phase, "cloudy").sun).toBe(
        WX_BASE + "/sun-" + phase + ".webp",
      );
  });
  it("the whole weather set stays small (< 400 KB across every file any phase can load)", () => {
    const unique = new Set(
      TIMES.flatMap((p) =>
        (["cloudy", "rain"] as const).flatMap((k) =>
          Object.values(weatherAssetUrls(p, k)),
        ),
      ),
    );
    const bytes = [...unique].reduce(
      (n, u) => n + readFileSync(resolve(publicDir, "." + u)).length,
      0,
    );
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThan(400 * 1024);
  });
});

describe("sun-patch dimming and the room grade", () => {
  it("day phases remove most of the baked sun patch; night has none to remove", () => {
    for (const kind of ["cloudy", "rain"] as const) {
      expect(roomGrade("noon", kind).sun).toBeGreaterThan(0.85);
      expect(roomGrade("night", kind).sun).toBe(0);
    }
    expect(roomGrade("noon", "rain").sun).toBeGreaterThan(
      roomGrade("dusk", "rain").sun,
    );
  });
  it("the multiply tint only ever darkens (all channels <= 1), storm darker than rain", () => {
    for (const phase of TIMES)
      for (const kind of ["cloudy", "rain"] as const) {
        const { tint } = roomGrade(phase, kind);
        for (const c of tint) {
          expect(c).toBeGreaterThan(0.9);
          expect(c).toBeLessThanOrEqual(1);
        }
      }
    const rain = roomGrade("noon", "rain").tint;
    const storm = roomGrade("noon", "rain", true).tint;
    expect(storm[0]).toBeLessThan(rain[0]);
  });
  it("rain by day is not blue (morning / noon cloud tones stay near neutral)", () => {
    for (const phase of ["morning", "noon"] as const) {
      const [L] = skyPalette(phase, "rain");
      expect(L[2] - L[0]).toBeLessThan(30);
    }
  });
});

describe("seamless loop: every periodic motion repeats exactly every WX_PERIOD_S", () => {
  const layouts = [buildRainLayout(false), buildRainLayout(true)];
  const T = [0, 1.25, 7.5, 31.9, 82.04];

  it("the period is a whole number of frames and divides every sparkle / rivulet period", () => {
    expect(Number.isInteger(WX_PERIOD_S * WX_FPS)).toBe(true);
    for (const p of [...SPARKLE_PERIODS, ...RIVULET_PERIODS])
      expect(WX_PERIOD_S % p).toBe(0);
    expect(WX_PERIOD_S % 32).toBe(0); // the lightning pulse train
  });
  it("streaks, rivulets, bead sparkle, clouds and lightning are identical at t and t + period", () => {
    for (const L of layouts)
      for (const t of T) {
        for (const s of L.streaks) {
          const a = streakPos(s, t, L.tanA);
          const b = streakPos(s, t + WX_PERIOD_S, L.tanA);
          expect(b.x).toBeCloseTo(a.x, 6);
          expect(b.y).toBeCloseTo(a.y, 6);
        }
        for (const r of L.rivulets) {
          const a = rivuletPos(r, t);
          const b = rivuletPos(r, t + WX_PERIOD_S);
          expect(b.x).toBeCloseTo(a.x, 6);
          expect(b.y).toBeCloseTo(a.y, 6);
        }
        for (const bd of L.beads)
          expect(beadSparkle(bd, t + WX_PERIOD_S)).toBeCloseTo(
            beadSparkle(bd, t),
            9,
          );
        expect(cloudShift("back", t + WX_PERIOD_S)).toBeCloseTo(
          cloudShift("back", t),
          9,
        );
        expect(cloudShift("front", t + WX_PERIOD_S)).toBeCloseTo(
          cloudShift("front", t),
          9,
        );
        expect(lightning(t + WX_PERIOD_S)).toBeCloseTo(lightning(t), 9);
      }
  });
  it("the layout is deterministic (same seed, same drops) and storm differs from rain", () => {
    expect(buildRainLayout(false)).toEqual(buildRainLayout(false));
    expect(buildRainLayout(true).tanA).toBeGreaterThan(
      buildRainLayout(false).tanA,
    );
  });
  it("the static frame (reduced motion) is a whole frame inside the loop", () => {
    expect(WX_STATIC_T).toBeGreaterThanOrEqual(0);
    expect(WX_STATIC_T).toBeLessThan(WX_PERIOD_S);
    expect(Number.isInteger(WX_STATIC_T * WX_FPS)).toBe(true);
  });
});
