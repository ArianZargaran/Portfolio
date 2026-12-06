// @vitest-environment node
/* M8: the media byte check (scripts/ci/check-media.mjs) passes on the
   shipped clips and fails on an oversize fixture. */
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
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

  it("on the shipped clips (typing, nod, 6 each of S1a, T6, S1b, T2): the static worst case, with the S5 reserve, fits the visit budget (enforced, not runtime-gated); the multi-hover model stays inside the caps", () => {
    const r = run();
    // Raised 6 Dec 2026 (Ari: "raise the visit budget so the clips can
    // play"): base + one variant per action (S1b and T2 included) + the S5
    // phone check reserve (v28 maxima 119,520 / 130,013 B) is a plain `ok`
    // line again, 953.6 / 1224.3 kB under 954.4 / 1224.7 kB.
    expect(r.stdout).toContain(
      "ok   worst-case av1 visit (base + one variant per action + reserved s5 119.5 kB): 953.6 kB / 954.4 kB",
    );
    expect(r.stdout).toContain(
      "ok   worst-case h264 visit (base + one variant per action + reserved s5 130.0 kB): 1224.3 kB / 1224.7 kB",
    );
    expect(r.stdout).not.toContain("runtime-gated");
    // Every multi-hover model line passes, and the runtime peak is inside
    // the cap in both codecs (the egg nod is always fetched).
    const multi = r.stdout
      .split("\n")
      .filter((l) => l.includes("multi-hover") && l.includes("runtime peak"));
    expect(multi).toHaveLength(
      2 * 2 * 5 /* codecs x eggs x orders (largest first + 4 families) */,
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
        `ok   multi-hover av1 visit (4x every variant, t6 first, ${when}): 5 variant(s) [s1a 0, s1b 0, t2 0, t6 5] + nod.k180 fetched, runtime peak 912.4 kB / 954.4 kB`,
      );
      expect(r.stdout).toContain(
        `ok   multi-hover av1 visit (4x every variant, t2 first, ${when}): 4 variant(s) [s1a 0, s1b 0, t2 4, t6 0] + nod.k180 fetched, runtime peak 905.2 kB / 954.4 kB`,
      );
      expect(r.stdout).toContain(
        `ok   multi-hover h264 visit (4x every variant, s1b first, ${when}): 5 variant(s) [s1a 0, s1b 5, t2 0, t6 0] + nod.k180 fetched, runtime peak 1123.8 kB / 1224.7 kB`,
      );
    }
  });

  interface Budgets {
    visitBudget: Record<"av1" | "h264", number>;
    reserved: Record<string, Record<"av1" | "h264", number>>;
    staticWorstCase: string;
  }
  describe("the visit cap still fails the build when it is exceeded (mutation)", () => {
    let dir: string;
    beforeEach(() => {
      dir = mkdtempSync(path.join(tmpdir(), "hero-media-cap-"));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));
    const mutate = (change: (b: Budgets) => void) => {
      const b = JSON.parse(readFileSync("media-budgets.json", "utf8"));
      change(b);
      const file = path.join(dir, "budgets.json");
      writeFileSync(file, JSON.stringify(b));
      return run("--budgets", file);
    };

    it("ships enforced: not runtime-gated", () => {
      const b = JSON.parse(readFileSync("media-budgets.json", "utf8"));
      expect(b.staticWorstCase).toBe("enforced");
      expect(b.visitBudget).toEqual({ av1: 954_368, h264: 1_224_704 });
      expect(b.reserved.s5).toMatchObject({ av1: 119_520, h264: 130_013 });
    });

    it("passes at the exact worst case (953,618 B AV1 / 1,224,263 B H.264) and fails one byte under it", () => {
      const exact = mutate((b) => {
        b.visitBudget = { av1: 953_618, h264: 1_224_263 };
      });
      expect(exact.stdout).not.toMatch(/FAIL worst-case/);
      const under = mutate((b) => {
        b.visitBudget = { av1: 953_617, h264: 1_224_262 };
      });
      expect(under.status).toBe(1);
      expect(under.stdout).toMatch(/FAIL worst-case av1 visit .*: 953\.6 kB/);
      expect(under.stdout).toMatch(/FAIL worst-case h264 visit .*: 1224\.3 kB/);
    });

    it("fails when the old 768,000 / 993,280 B cap is put back (the shipped clips alone are 834.1 / 1094.3 kB)", () => {
      const r = mutate((b) => {
        b.visitBudget = { av1: 768_000, h264: 993_280 };
        b.reserved = {};
      });
      expect(r.status).toBe(1);
      expect(r.stdout).toMatch(/FAIL worst-case av1 visit .*: 834\.1 kB/);
      expect(r.stdout).toMatch(/FAIL worst-case h264 visit .*: 1094\.3 kB/);
    });

    it("fails when the S5 reserve grows past the headroom, and ignores the reserve once an s5 group is installed", () => {
      const grown = mutate((b) => {
        b.reserved.s5.av1 += 800;
      });
      expect(grown.status).toBe(1);
      expect(grown.stdout).toMatch(/FAIL worst-case av1 visit/);
      // Same reserve, but an s5 clip group exists: the reserve is replaced
      // by the real file (a 1,000 B stand-in here).
      const shipped = path.join(dir, "clips");
      mkdirSync(shipped);
      for (const f of readdirSync("app/scene/hero/media"))
        copyFileSync(
          path.join("app/scene/hero/media", f),
          path.join(shipped, f),
        );
      writeFileSync(path.join(shipped, "s5.k0.av1.mp4"), Buffer.alloc(1_000));
      const file = path.join(dir, "b2.json");
      const b = JSON.parse(readFileSync("media-budgets.json", "utf8"));
      b.reserved.s5.av1 = 10_000_000;
      writeFileSync(file, JSON.stringify(b));
      const r = run("--budgets", file, "--dir", shipped, "--no-manifest");
      expect(r.stdout).not.toMatch(/worst-case av1 visit .*reserved s5/);
      expect(r.stdout).toMatch(
        /ok {3}worst-case av1 visit \(base \+ one variant per action\): 835\.1 kB/,
      );
    });

    it('"runtime-gated" is still opt-in and downgrades an over-cap static sum to info (not the shipped setting)', () => {
      const r = mutate((b) => {
        b.visitBudget = { av1: 768_000, h264: 993_280 };
        b.staticWorstCase = "runtime-gated";
        b.reserved = {};
      });
      expect(r.stdout).toContain(
        "info worst-case av1 visit (base + one variant per action): 834.1 kB / 768.0 kB (over: runtime-gated",
      );
    });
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
      expect(r.stdout).toMatch(/worst-case av1 visit .*: 559\.5 kB/);
      expect(r.status).toBe(0);
    });

    // Review N1: repeated hovers in one visit. The runtime keeps the egg
    // nod affordable, so the model admits floor((954.4 - 330 - 116) / 110) = 4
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
          `ok   multi-hover av1 visit (4x every variant, largest first, ${when}): 4 variant(s) [s1a 4] + nod.k180 fetched, runtime peak 886.0 kB / 954.4 kB`,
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
      // 954.4 - 330 - 116 = 508.4 kB for hovers: at most 4 s1a (4 x 110) or
      // 5 t6 (5 x 100), whichever family comes first.
      for (const when of ["egg after", "egg first"]) {
        expect(r.stdout).toContain(
          `ok   multi-hover av1 visit (4x every variant, largest first, ${when}): 4 variant(s) [s1a 4, t6 0] + nod.k180 fetched, runtime peak 886.0 kB / 954.4 kB`,
        );
        expect(r.stdout).toContain(
          `ok   multi-hover av1 visit (4x every variant, t6 first, ${when}): 5 variant(s) [s1a 0, t6 5] + nod.k180 fetched, runtime peak 946.0 kB / 954.4 kB`,
        );
      }
      expect(r.stdout).toMatch(/worst-case av1 visit .*: 775\.5 kB/);
      expect(r.stdout).not.toMatch(/FAIL/);
      expect(r.status).toBe(0);
    });
  });
});
