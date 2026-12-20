import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import {
  ACTIONS,
  BASE_LOOP,
  ENTRY_JOINS,
  LOCK_RECORDS,
  rectOf,
} from "./actions";
import { HERO_JOIN, V5_2_LOCK_RECORD, V5_2_LOCK_SHA256 } from "./join-config";
import { FAMILY_RECTS, HERO_RECT } from "./media";

const MEDIA_DIR = path.resolve(__dirname, "media");
const ROOT = path.resolve(__dirname, "../../..");
const manifest = JSON.parse(
  readFileSync(path.join(ROOT, "scripts/hero/hero-media.build.json"), "utf8"),
) as {
  rect_xywh: number[];
  locks: Record<string, { record: string; sha256: string }>;
  clips: Record<
    string,
    { first_frame: number; frames: number; fps: number; bytes: number }
  >;
};

describe("shipped hero clips match the registry", () => {
  const clips = [BASE_LOOP.clip, ...Object.values(ACTIONS).map((a) => a.clip)];

  it.each(clips.flatMap((c) => c.sources.map((s) => ({ c, s }))))(
    "$s.src",
    ({ c, s }) => {
      // Under Vitest the import resolves to the source path (the build hashes it).
      const name = path.basename(s.src);
      expect(existsSync(path.join(MEDIA_DIR, name))).toBe(true);
      const m = manifest.clips[name];
      expect(m.first_frame).toBe(c.firstFrame);
      expect(m.frames).toBe(c.frames);
      expect(m.fps).toBe(BASE_LOOP.fps);
      expect(s.bytes).toBe(m.bytes); // the budget's size table
      expect(name).toContain(s.codec === "av1" ? ".av1." : ".h264.");
    },
  );

  it("uses the same crop rect as the player", () => {
    expect(manifest.rect_xywh).toEqual([
      HERO_RECT.x,
      HERO_RECT.y,
      HERO_RECT.w,
      HERO_RECT.h,
    ]);
  });

  it("the family crops (hero-rects.json) match the manifest and the registry", () => {
    const m = manifest as unknown as {
      family_rects: Record<string, number[]>;
    };
    expect(Object.keys(m.family_rects).sort()).toEqual(
      Object.keys(FAMILY_RECTS).sort(),
    );
    for (const [f, r] of Object.entries(FAMILY_RECTS))
      expect(m.family_rects[f]).toEqual([r.x, r.y, r.w, r.h]);
    // A clip is baked at its family's crop, or at HERO_RECT when it has none.
    for (const a of Object.values(ACTIONS))
      expect(rectOf(a)).toEqual(FAMILY_RECTS[a.family] ?? HERO_RECT);
  });

  it("the bake scripts read the crop from hero-rects.json, not from literals", () => {
    const root = path.resolve(__dirname, "../../..");
    for (const f of [
      "crops.py",
      "prep.py",
      "quality.py",
      "variants.py",
      "build_web_media.py",
    ]) {
      const src = readFileSync(path.join(root, "scripts/hero", f), "utf8");
      expect(src).not.toMatch(/176\s*,\s*272\s*,\s*464\s*,\s*576/);
      expect(src).toContain("rects");
    }
  });

  it("stays small enough to commit (< 9 MB for every clip together)", () => {
    // Design A ships one baked clip per entry: typing, nod, 6 each of S1a,
    // T6, S1b, T2 and S5 = 38 clips x 2 codecs.
    // A visit fetches far less (the base plus a few variants, budget.ts /
    // check:media).
    const total = Object.values(manifest.clips).reduce(
      (a, c) => a + c.bytes,
      0,
    );
    expect(total).toBeLessThan(9 * 1024 * 1024);
  });

  it("ships no orphans: media/ = the registry = the build manifest", () => {
    const registry = [
      BASE_LOOP.clip,
      ...Object.values(ACTIONS).map((a) => a.clip),
    ]
      .flatMap((c) => c.sources.map((s) => path.basename(s.src)))
      .sort();
    const files = readdirSync(MEDIA_DIR)
      .filter((f) => f.endsWith(".mp4"))
      .sort();
    expect(files).toEqual(registry);
    expect(Object.keys(manifest.clips).sort()).toEqual(registry);
  });

  it("keeps clips and build metadata out of public/ (nothing internal is served)", () => {
    const pub = path.join(
      ROOT,
      "public/scene/home-office.desk.coding.dusk.clear/hero",
    );
    expect(existsSync(pub)).toBe(false);
  });
});

describe("lock ids and shas have one source (LOCK_RECORDS)", () => {
  it("join-config derives the v5_2 record and sha from LOCK_RECORDS.typing", () => {
    expect(V5_2_LOCK_RECORD).toBe(LOCK_RECORDS.typing.record);
    expect(V5_2_LOCK_SHA256).toBe(LOCK_RECORDS.typing.sha256);
    expect(HERO_JOIN.loop).toBe(LOCK_RECORDS.typing.record);
  });

  it("every installed action cites its LOCK_RECORDS entry", () => {
    const byFamily = {
      nod: LOCK_RECORDS.nod,
      s1a: LOCK_RECORDS.s1a,
      t6: LOCK_RECORDS.t6,
      s1b: LOCK_RECORDS.s1b,
      t2: LOCK_RECORDS.t2,
      s5: LOCK_RECORDS.s5,
    } as const;
    for (const a of Object.values(ACTIONS)) {
      const l = byFamily[a.family as keyof typeof byFamily];
      expect(a.lock).toBe(`${l.record} (sha256 ${l.sha256})`);
    }
  });

  it("the S1a lock is the one Ari approved (t1014s5523, locks_now29)", () => {
    expect(LOCK_RECORDS.s1a).toEqual({
      record: "LOCK_PAINTED_CHAR_ACTION_S1A_GLANCE_UP_V2",
      sha256:
        "6de9b1acea9264c7f62a4c5d46f72c00bd2af177b9b646b0a9a151b185538027",
    });
  });

  it("the T6 lock is the one Ari approved (t1029s5606), under its current HEADPHONES name (rename t1043s5696, locks_now31)", () => {
    expect(LOCK_RECORDS.t6).toEqual({
      record: "LOCK_PAINTED_CHAR_ACTION_T6_HEADPHONES_GROOVE_V3",
      sha256:
        "2b9fe39264043bca3f975c652118f7b1f28d3090c4b33de0ac780774e0d30e69",
    });
  });

  it("the S1b and T2 locks are the ones Ari approved (t1066s5979, locks_now34)", () => {
    expect(LOCK_RECORDS.s1b).toEqual({
      record: "LOCK_PAINTED_CHAR_ACTION_S1B_BOUNCE_STRONG_V3",
      sha256:
        "428bbb13f3c3fba7966d6ec3b1ddd66e4b5f07a041677752fd5fdbe874366c4c",
    });
    expect(LOCK_RECORDS.t2).toEqual({
      record: "LOCK_PAINTED_CHAR_ACTION_T2_DOZE_V3",
      sha256:
        "cdf726291029a828d4470762d6a32794ab4dbb469a0f5905ef077a776780a319",
    });
  });

  it("hero-media.build.json's locks block agrees with LOCK_RECORDS", () => {
    expect(manifest.locks.t6).toMatchObject(LOCK_RECORDS.t6);
    expect(manifest.locks.typing).toMatchObject(LOCK_RECORDS.typing);
    expect(manifest.locks.nod_v4).toMatchObject(LOCK_RECORDS.nod);
    expect(manifest.locks.s1a).toMatchObject(LOCK_RECORDS.s1a);
    expect(manifest.locks.s1b).toMatchObject(LOCK_RECORDS.s1b);
    expect(manifest.locks.t2).toMatchObject(LOCK_RECORDS.t2);
    expect(manifest.locks.s5).toMatchObject(LOCK_RECORDS.s5);
  });

  it('the S5 lock is the one Ari approved (t1109u, "Option C is locked", locks_now35)', () => {
    expect(LOCK_RECORDS.s5).toEqual({
      record: "LOCK_PAINTED_CHAR_ACTION_S5_PHONE_CHECK_V45_OPTION_C",
      sha256:
        "d6a29a926201560434b68bf46cddf3098447766c5f75f851df53261e3c216896",
    });
  });

  it("S5 is the locked v45 (Option C), not the rejected v1 (Ari t1067u): 6 entries x 2 codecs, 48 frames, built from the v45 lock's encodes", () => {
    const s5 = Object.values(ACTIONS).filter((x) => x.family === "s5");
    expect(s5.map((a) => a.id)).toEqual(ENTRY_JOINS.map((k) => `s5.k${k}`));
    const names = Object.keys(manifest.clips).filter((k) =>
      k.startsWith("s5."),
    );
    expect(names).toHaveLength(12);
    for (const n of names) {
      const m = manifest.clips[n] as unknown as {
        frames: number;
        built_from: string;
        proof: string;
      };
      expect(m.frames).toBe(48);
      expect(m.built_from).toContain(
        "v45_optionC_assembly/clip/s5.bodylean.v45.",
      );
      expect(m.proof).toMatch(
        /^locked: .*LOCK_PAINTED_CHAR_ACTION_S5_PHONE_CHECK_V45_OPTION_C/,
      );
      expect(m.proof).not.toContain("NOT LOCKED");
    }
    for (const a of s5) {
      expect(a.frames).toBe(48);
      expect(a.rect).toEqual({ x: 144, y: 272, w: 640, h: 448 });
    }
    expect(
      readdirSync(MEDIA_DIR).filter((f) => f.startsWith("s5.")),
    ).toHaveLength(12);
  });

  it("every shipped S5 clip fits the lock's encode caps (AV1 <= 120,000 B, H.264 <= 130,013 B: the old reserve)", () => {
    for (const a of Object.values(ACTIONS).filter((x) => x.family === "s5"))
      for (const s of a.clip.sources) {
        const bytes = readFileSync(
          path.join(MEDIA_DIR, path.basename(s.src)),
        ).length;
        expect(bytes).toBe(s.bytes);
        expect(bytes).toBeLessThanOrEqual(
          s.codec === "av1" ? 120_000 : 130_013,
        );
      }
  });

  it("every S1a clip file is the one baked for its entry (s1a.k<entry>.*)", () => {
    for (const a of Object.values(ACTIONS).filter((x) => x.family === "s1a")) {
      expect(a.id).toBe(`s1a.k${a.entry}`);
      for (const s of a.clip.sources)
        expect(path.basename(s.src).startsWith(`s1a.k${a.entry}.`)).toBe(true);
      const m = manifest.clips as Record<string, { join?: number }>;
      expect(m[`s1a.k${a.entry}.av1.mp4`].join).toBe(a.entry);
      expect(m[`s1a.k${a.entry}.h264.mp4`].join).toBe(a.entry);
    }
  });

  it("every T6 clip file is the one baked for its entry (t6.k<entry>.*)", () => {
    const t6 = Object.values(ACTIONS).filter((x) => x.family === "t6");
    expect(t6.map((a) => a.entry)).toEqual([0, 36, 72, 108, 144, 180]);
    for (const a of t6) {
      expect(a.id).toBe(`t6.k${a.entry}`);
      for (const s of a.clip.sources)
        expect(path.basename(s.src).startsWith(`t6.k${a.entry}.`)).toBe(true);
      const m = manifest.clips as Record<string, { join?: number }>;
      expect(m[`t6.k${a.entry}.av1.mp4`].join).toBe(a.entry);
      expect(m[`t6.k${a.entry}.h264.mp4`].join).toBe(a.entry);
    }
  });

  // The shipped T6 files must be the lock's own encodes, byte for byte
  // (Ari t1029s5606: use the locked assets only). Needs the read-only design
  // brain (HERO_BRAIN, default /workspace/portfolio-brain); skipped without.
  const BRAIN = process.env.HERO_BRAIN ?? "/workspace/portfolio-brain";
  const LOCK_DIR = path.join(
    BRAIN,
    "scenes/home-office.desk.coding.dusk.clear/m2/variants/char_painted",
  );
  const T6_LOCK = path.join(
    LOCK_DIR,
    "LOCK_PAINTED_CHAR_ACTION_T6_HEADPHONES_GROOVE_V3.json",
  );
  describe.skipIf(!existsSync(T6_LOCK))("T6 v3 lock (design brain)", () => {
    it("the 12 T6 files are byte-identical to the T6 v3 lock's encodes", () => {
      const raw = readFileSync(T6_LOCK);
      expect(createHash("sha256").update(raw).digest("hex")).toBe(
        LOCK_RECORDS.t6.sha256,
      );
      const lock = JSON.parse(raw.toString("utf8")) as {
        variants: Record<
          string,
          {
            entry_k: number;
            encodes: Record<
              "av1" | "h264",
              { path: string; bytes: number; sha256: string }
            >;
          }
        >;
      };
      let n = 0;
      for (const v of Object.values(lock.variants))
        for (const codec of ["av1", "h264"] as const) {
          const e = v.encodes[codec];
          const name = `t6.k${v.entry_k}.${codec}.mp4`;
          expect(path.basename(e.path)).toBe(name);
          const buf = readFileSync(path.join(MEDIA_DIR, name));
          expect(buf.length).toBe(e.bytes);
          expect(createHash("sha256").update(buf).digest("hex")).toBe(e.sha256);
          expect(
            (manifest.clips[name] as unknown as { sha256: string }).sha256,
          ).toBe(e.sha256);
          n++;
        }
      expect(n).toBe(12);
    });
  });

  it("ships no bounce v2 media (an asset inside the v5_2 record only)", () => {
    expect(readdirSync(MEDIA_DIR).filter((f) => /^bounce\./.test(f))).toEqual(
      [],
    );
  });

  // S1b v3 and T2 v3 are locked as they are (Ari t1066s5979): the shipped
  // files must be the locks' own encodes, byte for byte.
  // S5 v45 (Option C) is locked too (Ari t1109u): its lock record has a
  // different shape (variants.H<k>_k<k>.clips.<codec>, brain-relative paths
  // named s5.bodylean.v45.k<k>.crop640x448.<codec>.mp4), so it has its own block.
  describe("s5 lock (design brain)", () => {
    const file = path.join(LOCK_DIR, `${LOCK_RECORDS.s5.record}.json`);
    describe.skipIf(!existsSync(file))("with the lock file", () => {
      it("the 12 files are byte-identical to the lock's encodes (crop 640x448 at 144,272; 48 frames)", () => {
        const raw = readFileSync(file);
        expect(createHash("sha256").update(raw).digest("hex")).toBe(
          LOCK_RECORDS.s5.sha256,
        );
        const lock = JSON.parse(raw.toString("utf8")) as {
          status: string;
          locked: boolean;
          crop_xywh: number[];
          frames_per_clip: number;
          variants: Record<
            string,
            {
              entry_k: number;
              frames: number;
              clips: Record<
                "av1" | "h264",
                { path: string; bytes: number; sha256: string }
              >;
            }
          >;
        };
        expect(lock.status).toBe("LOCKED");
        expect(lock.locked).toBe(true);
        expect(lock.crop_xywh).toEqual([144, 272, 640, 448]);
        expect(lock.frames_per_clip).toBe(48);
        let n = 0;
        for (const v of Object.values(lock.variants)) {
          expect(v.frames).toBe(48);
          for (const codec of ["av1", "h264"] as const) {
            const e = v.clips[codec];
            expect(path.basename(e.path)).toBe(
              `s5.bodylean.v45.k${v.entry_k}.crop640x448.${codec}.mp4`,
            );
            const buf = readFileSync(
              path.join(MEDIA_DIR, `s5.k${v.entry_k}.${codec}.mp4`),
            );
            expect(buf.length).toBe(e.bytes);
            expect(createHash("sha256").update(buf).digest("hex")).toBe(
              e.sha256,
            );
            n++;
          }
        }
        expect(n).toBe(12);
      });
    });
  });

  describe.each([
    { fam: "s1b", rec: LOCK_RECORDS.s1b, frames: 36 },
    { fam: "t2", rec: LOCK_RECORDS.t2, frames: 72 },
  ])("$fam lock (design brain)", ({ fam, rec, frames }) => {
    const file = path.join(LOCK_DIR, `${rec.record}.json`);
    describe.skipIf(!existsSync(file))("with the lock file", () => {
      it("the 12 files are byte-identical to the lock's encodes", () => {
        const raw = readFileSync(file);
        expect(createHash("sha256").update(raw).digest("hex")).toBe(rec.sha256);
        const lock = JSON.parse(raw.toString("utf8")) as {
          variants: Record<
            string,
            {
              entry_k: number;
              frames: number;
              encodes: Record<
                "av1" | "h264",
                { path: string; bytes: number; sha256: string }
              >;
            }
          >;
        };
        let n = 0;
        for (const v of Object.values(lock.variants)) {
          expect(v.frames).toBe(frames);
          for (const codec of ["av1", "h264"] as const) {
            const e = v.encodes[codec];
            const name = `${fam}.k${v.entry_k}.${codec}.mp4`;
            expect(path.basename(e.path)).toBe(name);
            const buf = readFileSync(path.join(MEDIA_DIR, name));
            expect(buf.length).toBe(e.bytes);
            expect(createHash("sha256").update(buf).digest("hex")).toBe(
              e.sha256,
            );
            n++;
          }
        }
        expect(n).toBe(12);
      });
    });
  });
});
