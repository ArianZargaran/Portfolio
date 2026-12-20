/* The hero plays the clips of its own time-of-day phase, with the REAL clips
   (no stubs; v4 render, Ari t1121u). The server (this run's pinned clock,
   scripts/e2e/clocks.mjs, run once per phase by test:e2e:tod) picks one phase;
   this spec checks, for whichever phase that is (dusk included):
   - the player mounts on it (data-phase = /api/scene-state's time) and the
     typing loop actually plays (a blob: source whose currentTime advances);
   - exactly one clip is fetched at first, the phase's typing loop, and its size
     on the wire is the size recorded for THAT phase in hero-media.build.json;
   - a poster glance and a phone check fetch and attach that phase's S1a and S5
     variants, again at the phase's recorded sizes, and the whole visit stays
     inside the per-visit budget (one phase per visit: no other phase's clip is
     ever requested). */

export {};

interface Entry {
  bytes: number;
}
interface Manifest {
  clips: Record<string, Entry>;
  phases: Record<string, { clips: Record<string, Entry> }>;
}

const BUDGET = { av1: 954_368, h264: 1_224_704 } as const;
const HOVER_MQ = "(any-hover: hover) and (any-pointer: fine)";
const POSTER = '.scene_hits--laptop [data-object="queen-poster"]';
const PHONE = '.scene_hits--laptop [data-object="phone"]';
const LIVE = ".hero[data-state=live][data-reactions=ready]";

/** "s1a.k36.h264-Ab_1.mp4" -> ["s1a.k36", "h264", "s1a.k36.h264.mp4"]. */
const parse = (url: string) => {
  const m = /\/([a-z0-9.]+)\.(av1|h264)-[\w-]+\.mp4(\?|$)/.exec(url);
  expect(m, url).to.not.eq(null);
  return {
    id: m![1],
    codec: m![2] as "av1" | "h264",
    file: m![1] + "." + m![2] + ".mp4",
  };
};

describe("hero plays its own phase's real clips (one phase per visit)", () => {
  let phase = "";
  let sizes: Record<string, Entry> = {};

  before(() => {
    cy.request("/api/scene-state").then((res) => {
      phase = res.body.time as string;
    });
    cy.readFile<Manifest>("scripts/hero/hero-media.build.json").then((m) => {
      // Dusk is the locked set (manifest.clips); every other phase has its own.
      cy.then(() => {
        sizes = phase === "dusk" ? m.clips : m.phases[phase].clips;
        expect(Object.keys(sizes), phase).to.have.length(64);
      });
    });
  });

  /** The .mp4 requests of this visit with their on-the-wire body sizes. */
  const clipsOnWire = (win: Cypress.AUTWindow) =>
    win.performance
      .getEntriesByType("resource")
      .filter((e) => /\.mp4($|\?)/.test(e.name))
      .map((e) => ({
        ...parse(e.name),
        wire: (e as PerformanceResourceTiming).encodedBodySize,
      }));

  const visit = () => {
    cy.viewport(1440, 900);
    cy.visit("/", {
      onBeforeLoad(win) {
        win.localStorage.clear();
        Object.defineProperty(win.navigator, "connection", {
          configurable: true,
          get: () => ({ effectiveType: "4g" }),
        });
        const mm = win.matchMedia.bind(win);
        win.matchMedia = (q: string) =>
          q === HOVER_MQ
            ? ({ ...mm(q), matches: true, media: q } as MediaQueryList)
            : mm(q);
      },
    });
  };

  it("mounts on the server's phase, fetches only that phase's typing loop, and plays it", () => {
    visit();
    cy.get(LIVE, { timeout: 30_000 }).should(($hero) => {
      expect($hero.attr("data-phase")).to.eq(phase);
    });
    cy.get('video[data-clip="base"]').should(($v) => {
      const v = $v[0] as HTMLVideoElement;
      expect(v.src).to.match(/^blob:/);
      expect(v.readyState).to.be.gte(2);
      expect(v.paused).to.eq(false);
      expect(v.currentTime, "the loop is advancing").to.be.gt(0.3);
    });
    cy.window().then((win) => {
      const clips = clipsOnWire(win);
      expect(clips.map((c) => c.id)).to.deep.eq(["typing"]);
      const { codec, file, wire } = clips[0];
      expect(
        wire,
        "typing bytes on the wire = this phase's recorded size",
      ).to.eq(sizes[file].bytes);
      expect(
        Number(win.document.querySelector(".hero")!.getAttribute("data-bytes")),
      ).to.eq(sizes[file].bytes);
      expect(sizes[file].bytes).to.be.lte(BUDGET[codec]);
    });
  });

  it("a poster glance and the phone check fetch and attach this phase's S1a and S5 clips, inside the visit budget", () => {
    visit();
    cy.get(LIVE, { timeout: 30_000 });
    cy.get(POSTER).first().trigger("pointerover", {
      eventConstructor: "PointerEvent",
      pointerType: "mouse",
    });
    cy.get('video[data-clip^="s1a."][src^="blob:"]', {
      timeout: 30_000,
    }).should("have.length", 1);
    cy.get(PHONE).first().trigger("pointerover", {
      eventConstructor: "PointerEvent",
      pointerType: "mouse",
    });
    cy.get('video[data-clip^="s5."][src^="blob:"]', { timeout: 30_000 }).should(
      "have.length",
      1,
    );
    cy.window().then((win) => {
      const clips = clipsOnWire(win);
      const ids = clips.map((c) => c.id);
      expect(ids.filter((i) => i === "typing")).to.have.length(1);
      expect(ids.filter((i) => i.startsWith("s1a."))).to.have.length(1);
      expect(ids.filter((i) => i.startsWith("s5."))).to.have.length(1);
      // Every request is one of this phase's files, at its recorded size.
      let total = 0;
      for (const c of clips) {
        expect(c.wire, c.file).to.eq(sizes[c.file].bytes);
        total += c.wire;
      }
      const codec = clips[0].codec;
      expect(clips.every((c) => c.codec === codec)).to.eq(true);
      expect(total, "one phase's visit total").to.be.lte(BUDGET[codec]);
      expect(
        Number(win.document.querySelector(".hero")!.getAttribute("data-bytes")),
      ).to.eq(total);
    });
  });
});
