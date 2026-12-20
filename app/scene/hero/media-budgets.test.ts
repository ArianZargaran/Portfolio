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

/** A line about a time-of-day phase pack ("ok   [noon] ..."), not the dusk set. */
const isPhaseLine = (l: string) => /^(ok {2}|FAIL|info) \[[a-z-]+\] /.test(l);

describe("check-media (M8)", () => {
  it("passes on the shipped clips", () => {
    const r = run();
    expect(r.stdout).not.toMatch(/FAIL/);
    expect(r.status).toBe(0);
  });

  describe("time-of-day packs (v4 render): every phase is checked on its own", () => {
    const PHASES = [
      "dawn",
      "morning",
      "noon",
      "afternoon",
      "golden-hour",
      "night",
    ];
    // Worst-case visit per phase (base + one variant per action), kB, from
    // the shipped files: AV1 / H.264. The cap is the one visit budget.
    const WORST: Record<string, [string, string]> = {
      dawn: ["866.4", "1123.2"],
      morning: ["940.6", "1199.2"],
      noon: ["943.5", "1206.9"],
      afternoon: ["949.5", "1190.5"],
      "golden-hour": ["944.4", "1211.5"],
      night: ["744.1", "1056.7"],
    };

    let dir: string;
    beforeEach(() => {
      dir = mkdtempSync(path.join(tmpdir(), "hero-media-phases-"));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it("lists the six phases, each with 64 clips matching hero-media.build.json", () => {
      const budgets = JSON.parse(readFileSync("media-budgets.json", "utf8"));
      expect(budgets.phases).toEqual(PHASES);
      const r = run();
      for (const p of PHASES) {
        expect(r.stdout).toContain(
          `ok   [${p}] 64 clips in app/scene/hero/media/${p} (every phase ships the same 64 as dusk)`,
        );
        const matches = r.stdout
          .split("\n")
          .filter(
            (l) =>
              l.startsWith(`ok   [${p}] `) &&
              l.includes("matches hero-media.build.json"),
          );
        expect(matches).toHaveLength(64);
      }
    });

    it.each(PHASES)(
      "%s: the worst-case visit fits the unchanged per-visit budget in both codecs",
      (p) => {
        const r = run();
        expect(r.stdout).toContain(
          `ok   [${p}] worst-case av1 visit (base + one variant per action): ${WORST[p][0]} kB / 954.4 kB`,
        );
        expect(r.stdout).toContain(
          `ok   [${p}] worst-case h264 visit (base + one variant per action): ${WORST[p][1]} kB / 1224.7 kB`,
        );
        const multi = r.stdout
          .split("\n")
          .filter(
            (l) =>
              l.startsWith(`ok   [${p}] multi-hover`) &&
              l.includes("runtime peak"),
          );
        expect(multi).toHaveLength(24);
      },
    );

    it("a phase over the cap fails the build, and a missing phase folder is a failure", () => {
      const file = path.join(dir, "phases.json");
      const b = JSON.parse(readFileSync("media-budgets.json", "utf8"));
      // One byte under dusk's worst case would also fail dusk; shrink only
      // the cap below the tightest phase (afternoon AV1 949,457 B).
      b.visitBudget = { av1: 949_456, h264: 1_224_704 };
      writeFileSync(file, JSON.stringify(b));
      const r = run("--budgets", file);
      expect(r.status).toBe(1);
      expect(r.stdout).toMatch(/FAIL \[afternoon\] worst-case av1 visit/);
      expect(r.stdout).toMatch(/ok {3}\[night\] worst-case av1 visit/);
      const missing = path.join(dir, "missing.json");
      b.visitBudget = { av1: 954_368, h264: 1_224_704 };
      b.phases = [...PHASES, "dusk-2"];
      writeFileSync(missing, JSON.stringify(b));
      const m = run("--budgets", missing);
      expect(m.status).toBe(1);
      expect(m.stdout).toContain("FAIL [dusk-2] clip folder");
    });
  });

  it("on the shipped clips (typing, nod, 6 each of S1a, T6, S1b, T2, S5): the static worst case, with the real S5 clips and no reserve, fits the unchanged visit budget (enforced, not runtime-gated); the multi-hover model stays inside the caps", () => {
    const r = run();
    // Raised 6 Dec 2026 (Ari: "raise the visit budget so the clips can
    // play"), not raised again for S5 (locked 20 Dec 2026, t1109u): base +
    // one variant per action (S1b, T2 and S5 included) is a plain `ok` line,
    // 951.0 / 1223.7 kB under 954.4 / 1224.7 kB, with no reserved row.
    expect(r.stdout).toContain(
      "ok   worst-case av1 visit (base + one variant per action): 951.0 kB / 954.4 kB",
    );
    expect(r.stdout).toContain(
      "ok   worst-case h264 visit (base + one variant per action): 1223.7 kB / 1224.7 kB",
    );
    expect(r.stdout).not.toContain("reserved");
    expect(r.stdout).not.toContain("runtime-gated");
    // Every multi-hover model line passes, and the runtime peak is inside
    // the cap in both codecs (the egg nod is always fetched).
    const multi = r.stdout
      .split("\n")
      .filter(
        (l) =>
          l.includes("multi-hover") &&
          l.includes("runtime peak") &&
          !isPhaseLine(l),
      );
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
        `ok   multi-hover av1 visit (4x every variant, t6 first, ${when}): 5 variant(s) [s1a 0, s1b 0, s5 0, t2 0, t6 5] + nod.k180 fetched, runtime peak 912.4 kB / 954.4 kB`,
      );
      expect(r.stdout).toContain(
        `ok   multi-hover av1 visit (4x every variant, t2 first, ${when}): 4 variant(s) [s1a 0, s1b 0, s5 0, t2 4, t6 0] + nod.k180 fetched, runtime peak 905.2 kB / 954.4 kB`,
      );
      expect(r.stdout).toContain(
        `ok   multi-hover h264 visit (4x every variant, s1b first, ${when}): 5 variant(s) [s1a 0, s1b 5, s5 0, t2 0, t6 0] + nod.k180 fetched, runtime peak 1123.8 kB / 1224.7 kB`,
      );
      // The S5 phone hover alone still fits, in both codecs, with the egg nod
      // kept affordable: 4 variants (AV1), or 4 plus one S1a (H.264).
      expect(r.stdout).toContain(
        `ok   multi-hover av1 visit (4x every variant, s5 first, ${when}): 4 variant(s) [s1a 0, s1b 0, s5 4, t2 0, t6 0] + nod.k180 fetched, runtime peak 909.6 kB / 954.4 kB`,
      );
      expect(r.stdout).toContain(
        `ok   multi-hover h264 visit (4x every variant, s5 first, ${when}): 5 variant(s) [s1a 1, s1b 0, s5 4, t2 0, t6 0] + nod.k180 fetched, runtime peak 1223.3 kB / 1224.7 kB`,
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
      // S5 ships (t1109u): the reserved.s5 placeholder is replaced by the
      // real clips, and the cap is the one set on 6 Dec 2026, not raised.
      expect(b.reserved).toEqual({});
    });

    it("passes at the exact worst case (950,962 B AV1 / 1,223,746 B H.264, S5 included) and fails one byte under it", () => {
      const exact = mutate((b) => {
        b.visitBudget = { av1: 950_962, h264: 1_223_746 };
      });
      expect(exact.stdout).not.toMatch(/FAIL worst-case/);
      expect(exact.status).toBe(0);
      const under = mutate((b) => {
        b.visitBudget = { av1: 950_961, h264: 1_223_745 };
      });
      expect(under.status).toBe(1);
      expect(under.stdout).toMatch(/FAIL worst-case av1 visit .*: 951\.0 kB/);
      expect(under.stdout).toMatch(/FAIL worst-case h264 visit .*: 1223\.7 kB/);
    });

    it("keeps the unchanged cap above the shipped worst case by the headroom the S5 install measured (3,406 B AV1 / 958 B H.264)", () => {
      const b = JSON.parse(
        readFileSync("media-budgets.json", "utf8"),
      ) as Budgets;
      expect(b.visitBudget.av1 - 950_962).toBe(3_406);
      expect(b.visitBudget.h264 - 1_223_746).toBe(958);
    });

    it("fails when the old 768,000 / 993,280 B cap is put back (the shipped clips, S5 included, are 951.0 / 1223.7 kB)", () => {
      const r = mutate((b) => {
        b.visitBudget = { av1: 768_000, h264: 993_280 };
        b.reserved = {};
      });
      expect(r.status).toBe(1);
      expect(r.stdout).toMatch(/FAIL worst-case av1 visit .*: 951\.0 kB/);
      expect(r.stdout).toMatch(/FAIL worst-case h264 visit .*: 1223\.7 kB/);
    });

    it("a reserved row (an action planned but not shipped) still counts toward the worst case and fails when it outgrows the headroom; it is ignored once its clip group is installed", () => {
      // Headroom the S5 install left: 3,406 B AV1 / 958 B H.264.
      const fits = mutate((b) => {
        b.reserved = { fx: { av1: 3_406, h264: 958 } };
      });
      expect(fits.status).toBe(0);
      expect(fits.stdout).toContain(
        "ok   worst-case av1 visit (base + one variant per action + reserved fx 3.4 kB): 954.4 kB / 954.4 kB",
      );
      const grown = mutate((b) => {
        b.reserved = { fx: { av1: 3_407, h264: 958 } };
      });
      expect(grown.status).toBe(1);
      expect(grown.stdout).toMatch(/FAIL worst-case av1 visit .*reserved fx/);
      // Same oversize reserve, but an fx clip group exists: the reserve is
      // replaced by the real file (a 1,000 B stand-in here).
      const shipped = path.join(dir, "clips");
      mkdirSync(shipped);
      for (const f of readdirSync("app/scene/hero/media").filter((n) =>
        n.endsWith(".mp4"),
      ))
        copyFileSync(
          path.join("app/scene/hero/media", f),
          path.join(shipped, f),
        );
      writeFileSync(path.join(shipped, "fx.k0.av1.mp4"), Buffer.alloc(1_000));
      const file = path.join(dir, "b2.json");
      const b = JSON.parse(readFileSync("media-budgets.json", "utf8"));
      b.reserved = { fx: { av1: 10_000_000, h264: 10_000_000 } };
      writeFileSync(file, JSON.stringify(b));
      const r = run("--budgets", file, "--dir", shipped, "--no-manifest");
      expect(r.stdout).not.toMatch(/worst-case av1 visit .*reserved fx/);
      expect(r.stdout).toMatch(
        /ok {3}worst-case av1 visit \(base \+ one variant per action\): 952\.0 kB/,
      );
    });

    it('"runtime-gated" is still opt-in and downgrades an over-cap static sum to info (not the shipped setting)', () => {
      const r = mutate((b) => {
        b.visitBudget = { av1: 768_000, h264: 993_280 };
        b.staticWorstCase = "runtime-gated";
        b.reserved = {};
      });
      expect(r.stdout).toContain(
        "info worst-case av1 visit (base + one variant per action): 951.0 kB / 768.0 kB (over: runtime-gated",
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
      expect(r.stdout).toMatch(/worst-case av1 visit .*: 440\.0 kB/);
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
      expect(r.stdout).toMatch(/worst-case av1 visit .*: 656\.0 kB/);
      expect(r.stdout).not.toMatch(/FAIL/);
      expect(r.status).toBe(0);
    });
  });
});
