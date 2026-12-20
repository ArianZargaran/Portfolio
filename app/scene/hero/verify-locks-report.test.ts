import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/* Review lock-v5_2-clean, Info 6: verify_locks.py crashed with
   FileNotFoundError when --report named a directory that didn't exist yet.
   It now creates it (mkdir -p). Needs python3 and the read-only design
   brain (HERO_BRAIN, default /workspace/portfolio-brain); skipped without. */
const ROOT = path.resolve(__dirname, "../../..");
const SCRIPT = path.join(ROOT, "scripts/hero/verify_locks.py");
const BRAIN = process.env.HERO_BRAIN ?? "/workspace/portfolio-brain";
const hasPython =
  spawnSync("python3", ["--version"], { encoding: "utf8" }).status === 0;

describe.skipIf(!hasPython || !existsSync(path.join(BRAIN, "tools")))(
  "verify_locks.py --report",
  () => {
    it("creates a missing nested report directory and writes lock_check.json", () => {
      const tmp = mkdtempSync(path.join(tmpdir(), "verify-locks-"));
      const report = path.join(tmp, "not", "there", "yet");
      try {
        const r = spawnSync(
          "python3",
          [SCRIPT, "--brain", BRAIN, "--report", report],
          {
            cwd: path.dirname(SCRIPT),
            encoding: "utf8",
            env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
            timeout: 60_000,
          },
        );
        expect(r.stderr).not.toContain("FileNotFoundError");
        expect(r.status).toBe(0);
        const out = JSON.parse(
          readFileSync(path.join(report, "lock_check.json"), "utf8"),
        ) as { result: string };
        expect(out.result).toBe("PASS");
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    }, 70_000);

    it("checks locks_now30 (70 records) and every file of the T6 v3 lock (t1029s5606)", () => {
      const tmp = mkdtempSync(path.join(tmpdir(), "verify-locks-"));
      try {
        const r = spawnSync(
          "python3",
          [SCRIPT, "--brain", BRAIN, "--report", tmp],
          {
            cwd: path.dirname(SCRIPT),
            encoding: "utf8",
            env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
            timeout: 60_000,
          },
        );
        expect(r.status).toBe(0);
        const out = JSON.parse(
          readFileSync(path.join(tmp, "lock_check.json"), "utf8"),
        ) as {
          result: string;
          lists: Record<string, { entries: number; sha256: string }>;
          locks: Record<
            string,
            { sha256: string; files?: number; mismatch_count?: number }
          >;
        };
        expect(out.result).toBe("PASS");
        expect(out.lists["tools/locks_now30.sha"]).toEqual({
          entries: 70,
          sha256:
            "2c2bd246f676ce4cb88f00b75ab77500aaa8b1aaef8dc6eeb3c5f9e8fcee1070",
        });
        const t6 = Object.entries(out.locks).find(([p]) =>
          p.endsWith("/LOCK_PAINTED_CHAR_ACTION_T6_SPEAKER_GROOVE_V3.json"),
        )?.[1];
        expect(t6).toMatchObject({
          sha256:
            "129bda2dd2c58afb35151b6a04dba9ac96ed56ed6d280afc0456dbf1673fa709",
          files: 1408,
          mismatch_count: 0,
        });
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    }, 70_000);

    it("checks locks_now31 (71 records) and the T6 headphones record: a rename of the same lock (t1043s5696)", () => {
      const tmp = mkdtempSync(path.join(tmpdir(), "verify-locks-"));
      try {
        const r = spawnSync(
          "python3",
          [SCRIPT, "--brain", BRAIN, "--report", tmp],
          {
            cwd: path.dirname(SCRIPT),
            encoding: "utf8",
            env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
            timeout: 60_000,
          },
        );
        expect(r.status).toBe(0);
        const out = JSON.parse(
          readFileSync(path.join(tmp, "lock_check.json"), "utf8"),
        ) as {
          result: string;
          lists: Record<string, { entries: number; sha256: string }>;
          locks: Record<
            string,
            {
              sha256: string;
              in_lists: Record<string, boolean | string>;
              files?: number;
              mismatch_count?: number;
            }
          >;
          t6_rename: Record<string, boolean>;
        };
        expect(out.result).toBe("PASS");
        expect(out.lists["tools/locks_now31.sha"]).toEqual({
          entries: 71,
          sha256:
            "0f94ad6a7fa4902da0e3ce43801627d194815b722b2d98822858d4e846aaf25e",
        });
        const hp = Object.entries(out.locks).find(([p]) =>
          p.endsWith("/LOCK_PAINTED_CHAR_ACTION_T6_HEADPHONES_GROOVE_V3.json"),
        )?.[1];
        expect(hp).toMatchObject({
          sha256:
            "2b9fe39264043bca3f975c652118f7b1f28d3090c4b33de0ac780774e0d30e69",
          files: 1408,
          mismatch_count: 0,
        });
        expect(hp?.in_lists["31"]).toBe(true);
        expect(hp?.in_lists["30"]).toBe("absent");
        expect(out.t6_rename).toEqual({
          same_files: true,
          same_file_count: true,
          same_digest: true,
          supersedes_speaker_sha: true,
          superseded_list: true,
        });
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    }, 70_000);

    it("checks locks_now35 (81 records) and every file of the S5 phone check v45 Option C lock (t1109u), including the files it pins by absolute path", () => {
      const tmp = mkdtempSync(path.join(tmpdir(), "verify-locks-"));
      try {
        const r = spawnSync(
          "python3",
          [SCRIPT, "--brain", BRAIN, "--report", tmp],
          {
            cwd: path.dirname(SCRIPT),
            encoding: "utf8",
            env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
            timeout: 60_000,
          },
        );
        expect(r.status).toBe(0);
        const out = JSON.parse(
          readFileSync(path.join(tmp, "lock_check.json"), "utf8"),
        ) as {
          result: string;
          mismatches: string[];
          lists: Record<string, { entries: number; sha256: string }>;
          locks: Record<
            string,
            {
              sha256: string;
              status?: string;
              in_lists: Record<string, boolean | string>;
              files?: number;
              mismatch_count?: number;
            }
          >;
        };
        expect(out.result).toBe("PASS");
        expect(out.mismatches).toEqual([]);
        expect(out.lists["tools/locks_now35.sha"]).toEqual({
          entries: 81,
          sha256:
            "3d13d90cbbb7b487da364c7186ca96c8be229730b4fa75ebcd3fc2263fdb135f",
        });
        const s5 = Object.entries(out.locks).find(([p]) =>
          p.endsWith(
            "/LOCK_PAINTED_CHAR_ACTION_S5_PHONE_CHECK_V45_OPTION_C.json",
          ),
        )?.[1];
        expect(s5).toMatchObject({
          sha256:
            "d6a29a926201560434b68bf46cddf3098447766c5f75f851df53261e3c216896",
          status: "LOCKED",
          files: 1881,
          mismatch_count: 0,
        });
        expect(s5?.in_lists["35"]).toBe(true);
        expect(s5?.in_lists["34"]).toBe("absent");
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    }, 70_000);
  },
);
