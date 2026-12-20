// @vitest-environment node
/* Time-of-day clip packs (v4 render, Ari t1121u): the six non-dusk phases
   ship the same 64 clips as dusk in app/scene/hero/media/<phase>/, recorded in
   hero-media.build.json (phases), loaded lazily and one phase at a time. */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { ACTIONS, actionsFor, BASE_LOOP, validateAction } from "./actions";
import { VISIT_BUDGET_BYTES } from "./caps";
import { DUSK_MEDIA, loadPhaseMedia, packUrl } from "./phase-media";
import { heroVisitMedia, resetHeroVisitForTests } from "./visit-media";

/** Counts which phase chunks were evaluated (the glob modules are replaced). */
const evaluated = vi.hoisted(() => [] as string[]);

const PHASES = [
  "dawn",
  "morning",
  "noon",
  "afternoon",
  "golden-hour",
  "night",
] as const;

const MEDIA_DIR = path.resolve(__dirname, "media");
const ROOT = path.resolve(__dirname, "../../..");
interface Entry {
  source_seq: string;
  join: number;
  first_frame: number;
  frames: number;
  fps: number;
  bytes: number;
  sha256: string;
}
const manifest = JSON.parse(
  readFileSync(path.join(ROOT, "scripts/hero/hero-media.build.json"), "utf8"),
) as {
  clips: Record<string, Entry>;
  phases: Record<string, { dir: string; clips: Record<string, Entry> }>;
};
const sha = (f: string) =>
  createHash("sha256").update(readFileSync(f)).digest("hex");

describe("the time-of-day packs on disk match hero-media.build.json (phases)", () => {
  it("covers exactly the six non-dusk phases", () => {
    expect(Object.keys(manifest.phases)).toEqual([...PHASES]);
  });

  it.each(PHASES)(
    "%s: 64 files = the dusk clip names, with the recorded size and sha256, frames, fps and joins of the dusk clip",
    (phase) => {
      const dir = path.join(MEDIA_DIR, phase);
      const p = manifest.phases[phase];
      expect(p.dir).toBe("app/scene/hero/media/" + phase);
      const files = readdirSync(dir).sort();
      expect(files).toEqual(Object.keys(manifest.clips).sort());
      expect(Object.keys(p.clips).sort()).toEqual(files);
      for (const f of files) {
        const e = p.clips[f];
        const buf = readFileSync(path.join(dir, f));
        expect(buf.length).toBe(e.bytes);
        expect(sha(path.join(dir, f))).toBe(e.sha256);
        const dusk = manifest.clips[f];
        expect([e.source_seq, e.join, e.first_frame, e.frames, e.fps]).toEqual([
          dusk.source_seq,
          dusk.join,
          dusk.first_frame,
          dusk.frames,
          dusk.fps,
        ]);
      }
    },
  );

  it("the dusk clips are untouched: each equals its recorded sha256 and no phase file equals a dusk file", () => {
    const dusk = new Set<string>();
    for (const [f, e] of Object.entries(manifest.clips)) {
      expect(sha(path.join(MEDIA_DIR, f))).toBe(e.sha256);
      dusk.add(e.sha256);
    }
    for (const p of Object.values(manifest.phases))
      for (const e of Object.values(p.clips))
        expect(dusk.has(e.sha256)).toBe(false);
  });

  it("dusk's folder holds only the 64 locked files plus the six phase folders", () => {
    const entries = readdirSync(MEDIA_DIR, { withFileTypes: true });
    expect(entries.filter((e) => e.isFile()).length).toBe(64);
    expect(
      entries
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort(),
    ).toEqual([...PHASES].sort());
    for (const p of PHASES)
      expect(existsSync(path.join(MEDIA_DIR, p, "typing.av1.mp4"))).toBe(true);
  });
});

describe("loadPhaseMedia: one phase's pack at a time", () => {
  it("dusk is the registry's own set and loads nothing", async () => {
    expect(await loadPhaseMedia("dusk")).toBe(DUSK_MEDIA);
    expect(DUSK_MEDIA.base).toBe(BASE_LOOP);
    expect(DUSK_MEDIA.pack).toBeUndefined();
    expect(actionsFor(DUSK_MEDIA)).toBe(ACTIONS);
  });

  it.each(PHASES)(
    "%s: base loop and every action clip point at that phase's own files, with the recorded byte sizes",
    async (phase) => {
      const m = await loadPhaseMedia(phase);
      expect(await loadPhaseMedia(phase)).toBe(m); // once per page load
      expect(m.id).toBe(phase);
      const want = manifest.phases[phase].clips;
      const check = (
        id: string,
        sources: { src: string; codec: string; bytes: number }[],
      ) => {
        expect(sources.map((s) => s.codec)).toEqual(["av1", "h264"]);
        for (const s of sources) {
          const name = path.basename(s.src);
          expect(name).toBe(id + "." + s.codec + ".mp4");
          expect(s.src).toContain("/media/" + phase + "/");
          expect(s.bytes).toBe(want[name].bytes);
        }
      };
      check("typing", m.base.clip.sources);
      expect(m.base.frames).toBe(BASE_LOOP.frames);
      expect(m.base.fps).toBe(BASE_LOOP.fps);
      const acts = actionsFor(m);
      expect(Object.keys(acts)).toEqual(Object.keys(ACTIONS));
      for (const a of Object.values(acts)) check(a.id, a.clip.sources);
      expect(actionsFor(m)).toBe(acts); // memoized: a clip keeps one identity
    },
  );

  it.each(PHASES)(
    "%s: the actions keep dusk's registry (ids, entry joins, windows, crops, frames) and pass validateAction",
    async (phase) => {
      const acts = actionsFor(await loadPhaseMedia(phase));
      for (const [id, a] of Object.entries(acts)) {
        const d = ACTIONS[id as keyof typeof ACTIONS];
        const { clip, ...meta } = a;
        const { clip: dClip, ...dMeta } = d;
        expect(meta).toEqual(dMeta);
        expect([clip.firstFrame, clip.frames]).toEqual([
          dClip.firstFrame,
          dClip.frames,
        ]);
        expect(validateAction(a, (await loadPhaseMedia(phase)).base)).toEqual(
          [],
        );
        expect(clip).not.toBe(dClip);
      }
    },
  );

  it.each(PHASES)(
    "%s: the worst-case visit (loop + largest variant of each family) fits the per-visit budget in both codecs",
    async (phase) => {
      const m = await loadPhaseMedia(phase);
      const acts = Object.values(actionsFor(m));
      for (const codec of ["av1", "h264"] as const) {
        const size = (c: typeof m.base.clip) =>
          c.sources.find((s) => s.codec === codec)!.bytes;
        const largest = new Map<string, number>();
        for (const a of acts)
          largest.set(
            a.family,
            Math.max(largest.get(a.family) ?? 0, size(a.clip)),
          );
        const total =
          size(m.base.clip) + [...largest.values()].reduce((x, y) => x + y, 0);
        expect(total).toBeLessThanOrEqual(VISIT_BUDGET_BYTES[codec]);
      }
    },
  );

  it("packUrl throws for a file the pack lacks", async () => {
    const m = await loadPhaseMedia("noon");
    expect(() => packUrl(m.pack!, "nope.av1.mp4")).toThrow(
      /hero media missing/,
    );
  });
});

describe("phase chunks are lazy: loading one phase evaluates only that phase", () => {
  beforeEach(() => {
    evaluated.length = 0;
    vi.resetModules();
    for (const p of PHASES)
      vi.doMock("./phase-media/" + p, () => {
        evaluated.push(p);
        return { default: { urls: {}, bytes: {} } };
      });
  });
  afterEach(() => vi.doUnmock("./phase-media/noon"));

  it("importing the registry and the player's media module evaluates no phase", async () => {
    await import("./phase-media");
    await import("./actions");
    expect(evaluated).toEqual([]);
  });

  it("loadPhaseMedia('noon') evaluates the noon chunk and no other; dusk evaluates none", async () => {
    const mod = await import("./phase-media");
    await mod.loadPhaseMedia("dusk");
    expect(evaluated).toEqual([]);
    await mod.loadPhaseMedia("noon").catch(() => undefined);
    expect(evaluated).toEqual(["noon"]);
    await mod.loadPhaseMedia("noon").catch(() => undefined);
    expect(evaluated).toEqual(["noon"]);
  });
});

describe("one phase per visit (visit-media)", () => {
  afterEach(resetHeroVisitForTests);

  it("the same phase shares one budget and store", () => {
    const a = heroVisitMedia("noon");
    expect(heroVisitMedia("noon")).toBe(a);
    expect(heroVisitMedia("noon").store).toBe(a.store);
    expect(a.phase).toBe("noon");
  });

  it("a phase change disposes the old store (blobs revoked, fetches aborted), starts a fresh budget and keeps the reaction ledger", async () => {
    const revoke = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => undefined);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:old");
    globalThis.fetch = vi.fn(() =>
      Promise.resolve(new Response(new Uint8Array(10))),
    ) as typeof fetch;
    const noon = heroVisitMedia("noon");
    noon.ledger = { at: 1, lastStart: { a: 2 }, starts: [3] };
    await noon.store.load("/x/noon.mp4", "video/mp4");
    const night = heroVisitMedia("night");
    expect(night).not.toBe(noon);
    expect(night.phase).toBe("night");
    expect(night.budget).not.toBe(noon.budget);
    expect(night.store).not.toBe(noon.store);
    expect(night.budget.spent).toBe(0);
    expect(night.ledger).toBe(noon.ledger);
    expect(revoke).toHaveBeenCalledWith("blob:old");
    expect(noon.store.url("/x/noon.mp4")).toBeUndefined();
    // Dusk is the default.
    resetHeroVisitForTests();
    expect(heroVisitMedia().phase).toBe("dusk");
  });
});
