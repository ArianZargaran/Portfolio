import { readFileSync } from "node:fs";
import path from "node:path";

import {
  FAMILY_RECTS,
  HERO_COMPOSITION,
  HERO_FEATHER_PX,
  HERO_RECT,
  heroBoxPercent,
  heroLayerStyle,
  heroRectKey,
  motionAllowed,
} from "./media";

describe("hero media placement", () => {
  it("crop rect sits inside the composition, on a 16 px grid", () => {
    const r = HERO_RECT;
    expect(r.x + r.w).toBeLessThanOrEqual(HERO_COMPOSITION.width);
    expect(r.y + r.h).toBeLessThanOrEqual(HERO_COMPOSITION.height);
    for (const v of [r.x, r.y, r.w, r.h]) expect(v % 16).toBe(0);
  });

  it("feather stays inside the static margin around the animated area", () => {
    // Animated union bbox of typing, the v5_1 bounce and E2 (hero-encoding-report/regions.json); the v5_2 clips use the same rect.
    const anim = { x1: 197, y1: 295, x2: 620, y2: 814 };
    const r = HERO_RECT;
    const margins = [
      anim.x1 - r.x,
      anim.y1 - r.y,
      r.x + r.w - anim.x2,
      r.y + r.h - anim.y2,
    ];
    for (const m of margins) expect(m).toBeGreaterThan(HERO_FEATHER_PX);
  });

  it("positions the clip as % of the composition", () => {
    expect(heroBoxPercent()).toEqual({
      left: "12.2222%",
      top: "30.2222%",
      width: "32.2222%",
      height: "64.0000%",
    });
  });
});

describe("per-crop hero layers (hero-rects.json is the one source)", () => {
  const json = JSON.parse(
    readFileSync(
      path.resolve(__dirname, "../../../scripts/hero/hero-rects.json"),
      "utf8",
    ),
  ) as { default: Record<string, number>; families: Record<string, never> };

  it("reads the default and the family crops from hero-rects.json", () => {
    expect(HERO_RECT).toEqual(json.default);
    expect(FAMILY_RECTS).toEqual(json.families);
    // The installed crop did not move.
    expect(HERO_RECT).toEqual({ x: 176, y: 272, w: 464, h: 576 });
  });

  it("every family crop sits inside the composition, on a 16 px grid,", () => {
    for (const r of Object.values(FAMILY_RECTS)) {
      expect(r.x + r.w).toBeLessThanOrEqual(HERO_COMPOSITION.width);
      expect(r.y + r.h).toBeLessThanOrEqual(HERO_COMPOSITION.height);
      for (const v of [r.x, r.y, r.w, r.h]) expect(v % 16).toBe(0);
    }
  });

  it("the S5 crop holds the phone, its stand, the head and the right shoulder with >= 20 px margin", () => {
    const r = FAMILY_RECTS.s5!;
    // D7 stand + phone pixels x638-716, y476-590; head/headphones x207-371,
    // hair top y298; the leaning torso and the moving hands (plan, review).
    const parts = { x1: 207, y1: 298, x2: 716, y2: 600 };
    expect(parts.x1 - r.x).toBeGreaterThanOrEqual(20);
    expect(parts.y1 - r.y).toBeGreaterThanOrEqual(20);
    expect(r.x + r.w - parts.x2).toBeGreaterThanOrEqual(20);
    expect(r.y + r.h - parts.y2).toBeGreaterThanOrEqual(20);
    // The installed crop cannot hold it (the v1 failure): it ends at x640.
    expect(HERO_RECT.x + HERO_RECT.w).toBeLessThan(parts.x2);
  });

  it("the layer of the default crop is exactly the box the player always had", () => {
    expect(heroLayerStyle()).toEqual({
      ...heroBoxPercent(),
      "--hero-feather-x": `${((HERO_FEATHER_PX / 464) * 100).toFixed(3)}%`,
      "--hero-feather-y": `${((HERO_FEATHER_PX / 576) * 100).toFixed(3)}%`,
    });
    expect(heroLayerStyle(HERO_RECT)).toMatchObject({
      left: "12.2222%",
      top: "30.2222%",
      width: "32.2222%",
      height: "64.0000%",
      "--hero-feather-x": "2.586%",
      "--hero-feather-y": "2.083%",
    });
  });

  it("a wider crop gets its own box and a feather of the same 12 px", () => {
    const r = { x: 144, y: 272, w: 640, h: 448 };
    expect(heroLayerStyle(r)).toEqual({
      left: "10.0000%",
      top: "30.2222%",
      width: "44.4444%",
      height: "49.7778%",
      "--hero-feather-x": "1.875%",
      "--hero-feather-y": "2.679%",
    });
    expect(heroRectKey(r)).toBe("144,272,640,448");
    expect(heroRectKey()).toBe("176,272,464,576");
  });
});

describe("motionAllowed", () => {
  const ok = { reducedMotion: false, laptop: true };
  it("allows the laptop composition with motion on", () => {
    expect(motionAllowed(ok)).toBe(true);
    expect(motionAllowed({ ...ok, effectiveType: "4g" })).toBe(true);
    expect(motionAllowed({ ...ok, effectiveType: "3g" })).toBe(true);
  });
  it("keeps the still for reduced motion, tablet/mobile, Save-Data and 2G", () => {
    expect(motionAllowed({ ...ok, reducedMotion: true })).toBe(false);
    expect(motionAllowed({ ...ok, laptop: false })).toBe(false);
    expect(motionAllowed({ ...ok, saveData: true })).toBe(false);
    expect(motionAllowed({ ...ok, effectiveType: "2g" })).toBe(false);
    expect(motionAllowed({ ...ok, effectiveType: "slow-2g" })).toBe(false);
  });
});
