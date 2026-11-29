// @vitest-environment node
/* M8: the media byte check (scripts/ci/check-media.mjs) passes on the
   shipped clips and fails on an oversize fixture. */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const run = (...args: string[]) =>
  spawnSync(process.execPath, ["scripts/ci/check-media.mjs", ...args], {
    encoding: "utf8",
  });

describe("check-media (M8)", () => {
  it("passes on the shipped clips", () => {
    const r = run();
    expect(r.stdout).not.toMatch(/FAIL/);
    expect(r.status).toBe(0);
  });

  it("on the shipped clips (typing, nod, 6 each of S1a, T6, S1b, T2, S5): the static worst case is over the visit budget and runtime-gated; the multi-hover model stays inside the caps", () => {
    const r = run();
    // One variant per action no longer fits a visit (S1b v3, T2 v3 and the
    // unlocked S5 v1 added): an info line, not a pass; the runtime gate and
    // the multi-hover model below are what hold the cap.
    expect(r.stdout).toContain(
      "info worst-case av1 visit (base + one variant per action): 953.7 kB / 768.0 kB (over: runtime-gated",
    );
    expect(r.stdout).toContain(
      "info worst-case h264 visit (base + one variant per action): 1246.5 kB / 993.3 kB (over: runtime-gated",
    );
    // Every multi-hover model line passes, and the runtime peak is inside
    // the cap in both codecs (the egg nod is always fetched).
    const multi = r.stdout
      .split("\n")
      .filter((l) => l.includes("multi-hover") && l.includes("runtime peak"));
    expect(multi).toHaveLength(
      2 * 2 * 6 /* codecs x eggs x orders (largest first + 5 families) */,
    );
    for (const l of multi) {
      expect(l).toMatch(/^ok /);
      expect(l).toContain("+ nod.k180 fetched");
      const [, peak, cap] = l.match(/runtime peak ([\d.]+) kB \/ ([\d.]+) kB/)!;
      expect(Number(peak)).toBeLessThanOrEqual(Number(cap));
    }
    // Spot checks, in the order of the model (egg after / egg first).
    for (const when of ["egg after", "egg first"]) {
      expect(r.stdout).toContain(
        `ok   multi-hover av1 visit (4x every variant, t6 first, ${when}): 3 variant(s) [s1a 0, s1b 0, s5 0, t2 0, t6 3] + nod.k180 fetched, runtime peak 727.7 kB / 768.0 kB`,
      );
      expect(r.stdout).toContain(
        `ok   multi-hover av1 visit (4x every variant, t2 first, ${when}): 3 variant(s) [s1a 1, s1b 0, s5 0, t2 2, t6 0] + nod.k180 fetched, runtime peak 767.8 kB / 768.0 kB`,
      );
      expect(r.stdout).toContain(
        `ok   multi-hover h264 visit (4x every variant, s5 first, ${when}): 3 variant(s) [s1a 0, s1b 1, s5 2, t2 0, t6 0] + nod.k180 fetched, runtime peak 993.3 kB / 993.3 kB`,
      );
    }
  });

  it("has no exceptions (the nod fits the reaction cap since the v5_2 install)", () => {
    const b = JSON.parse(readFileSync("media-budgets.json", "utf8")) as {
      exceptions: Record<string, unknown>;
    };
    expect(b.exceptions).toEqual({});
  });

  describe("fixtures", () => {
    let dir: string;
    beforeEach(() => {
      dir = mkdtempSync(path.join(tmpdir(), "hero-media-"));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));
    const clip = (name: string, bytes: number) =>
      writeFileSync(path.join(dir, name), Buffer.alloc(bytes));

    it("fails on a reaction clip over 120 kB (AV1)", () => {
      clip("typing.av1.mp4", 300_000);
      clip("fx.k72.av1.mp4", 120_001);
      const r = run("--dir", dir, "--no-manifest");
      expect(r.status).toBe(1);
      expect(r.stdout).toMatch(
        /FAIL fx\.k72\.av1\.mp4: 120\.0 kB \/ 120\.0 kB/,
      );
    });

    it("fails on a reaction clip over 160 kB (H.264), the nod included", () => {
      clip("nod.k180.h264.mp4", 160_001);
      const r = run("--dir", dir, "--no-manifest");
      expect(r.status).toBe(1);
      expect(r.stdout).toMatch(
        /FAIL nod\.k180\.h264\.mp4: 160\.0 kB \/ 160\.0 kB \(reaction\)/,
      );
    });

    it("fails when an explicit exception grows past its own cap", () => {
      const budgets = JSON.parse(readFileSync("media-budgets.json", "utf8"));
      budgets.exceptions = {
        nod: { av1: 165_000, h264: 218_000, reason: "fixture" },
      };
      const file = path.join(dir, "budgets.json");
      writeFileSync(file, JSON.stringify(budgets));
      clip("nod.h264.mp4", 218_001);
      const r = run("--budgets", file, "--dir", dir, "--no-manifest");
      expect(r.status).toBe(1);
      expect(r.stdout).toMatch(/FAIL nod\.h264\.mp4: .*exception: fixture/);
    });

    it("counts one variant per action toward the worst-case visit", () => {
      clip("typing.av1.mp4", 330_000);
      for (const k of [0, 36, 72, 108, 144, 180])
        clip(`speaker.k${k}.${String(k).padStart(8, "0")}.av1.mp4`, 110_000);
      const r = run("--dir", dir, "--no-manifest");
      expect(r.stdout).toMatch(/worst-case av1 visit .*: 440\.0 kB/);
      expect(r.status).toBe(0);
    });

    // Review N1: repeated hovers in one visit. The runtime keeps the egg
    // nod affordable, so the model admits floor((768 - 330 - 116) / 110) = 2
    // variants and the peak stays inside the cap whatever the egg's timing.
    const multiGlance = () => {
      clip("typing.av1.mp4", 330_000);
      clip("nod.k180.av1.mp4", 116_000);
      for (const k of [0, 36, 72, 108, 144, 180])
        clip(`s1a.k${k}.${String(k).padStart(8, "0")}.av1.mp4`, 110_000);
    };

    it("models repeated glances: the runtime never exceeds the visit cap and the egg nod still fits", () => {
      multiGlance();
      const r = run("--dir", dir, "--no-manifest");
      for (const when of ["egg after", "egg first"])
        expect(r.stdout).toContain(
          `ok   multi-hover av1 visit (4x every variant, largest first, ${when}): 2 variant(s) [s1a 2] + nod.k180 fetched, runtime peak 666.0 kB / 768.0 kB`,
        );
      expect(r.stdout).toMatch(/info every clip in one visit .*: 1106\.0 kB/);
      expect(r.status).toBe(0);
    });

    it("fails the multi-hover case when not even one hotspot clip fits beside the egg", () => {
      multiGlance();
      const budgets = JSON.parse(readFileSync("media-budgets.json", "utf8"));
      budgets.visitBudget = { av1: 500_000, h264: 993_280 };
      const file = path.join(dir, "budgets.json");
      writeFileSync(file, JSON.stringify(budgets));
      const r = run("--budgets", file, "--dir", dir, "--no-manifest");
      expect(r.status).toBe(1);
      expect(r.stdout).toMatch(
        /FAIL multi-hover av1 \(largest first, egg after\): at least one hover fits/,
      );
    });

    it("models two hotspot families (S1a + T6) in every order: never over the cap, the egg nod always fits", () => {
      multiGlance();
      for (const k of [0, 36, 72, 108, 144, 180])
        clip(`t6.k${k}.av1.mp4`, 100_000);
      const r = run("--dir", dir, "--no-manifest");
      // 768 - 330 - 116 = 322 kB for hovers: at most 3 (2 x 110 + 1 x 100,
      // or 3 x 100), whichever family comes first.
      for (const when of ["egg after", "egg first"]) {
        expect(r.stdout).toContain(
          `ok   multi-hover av1 visit (4x every variant, largest first, ${when}): 3 variant(s) [s1a 2, t6 1] + nod.k180 fetched, runtime peak 766.0 kB / 768.0 kB`,
        );
        expect(r.stdout).toContain(
          `ok   multi-hover av1 visit (4x every variant, t6 first, ${when}): 3 variant(s) [s1a 0, t6 3] + nod.k180 fetched, runtime peak 746.0 kB / 768.0 kB`,
        );
      }
      expect(r.stdout).toMatch(/worst-case av1 visit .*: 656\.0 kB/);
      expect(r.stdout).not.toMatch(/FAIL/);
      expect(r.status).toBe(0);
    });
  });
});
