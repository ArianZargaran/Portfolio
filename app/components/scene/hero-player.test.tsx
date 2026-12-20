/* eslint-disable testing-library/no-container, testing-library/no-node-access --
   The hero clips are aria-hidden <video>s with no role or text; this test
   checks which of them the player fetches and shows. */
import { act, render } from "@testing-library/react";

import { ACTIONS } from "~/scene/hero/actions";
import { VISIT_BUDGET_BYTES } from "~/scene/hero/caps";
import { heroLeft } from "~/scene/hero/leave";
import {
  heroHotspot,
  intentHeroReaction,
  requestHeroReaction,
} from "~/scene/hero/reaction-bus";
import { FETCH_LEAD_FRAMES } from "~/scene/hero/reactions";
import { resetHeroVisitForTests } from "~/scene/hero/visit-media";

import HeroPlayer from "./hero-player";
import {
  clipEl,
  installFakeNet,
  mountHero,
  settle,
  type FakeNet,
} from "./hero-player.harness";

const H264 = {
  typing: 442_525,
  nod: 147_578,
  s1aK36: 119_543,
  s1aK0: 117_692,
  t6K36: 126_461,
  s5K36: 127_355,
  s5K108: 129_496,
};
/** The per-visit H.264 cap (1196 KiB since 6 Dec 2026). */
const CAP = VISIT_BUDGET_BYTES.h264;

type Cb = () => void;
let net: FakeNet;
let frameCbs: { el: HTMLVideoElement; cb: Cb }[];
const originalRvfc = Object.getOwnPropertyDescriptor(
  HTMLVideoElement.prototype,
  "requestVideoFrameCallback",
);
const originalCanPlay = HTMLMediaElement.prototype.canPlayType;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "performance",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "setTimeout",
      "clearTimeout",
    ],
  });
  net = installFakeNet();
  frameCbs = [];
  HTMLMediaElement.prototype.play = () => Promise.resolve();
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.load = vi.fn();
  // happy-dom can't play AV1: "" -> the player picks H.264 (the last source).
  HTMLMediaElement.prototype.canPlayType = () => "";
});
afterEach(() => {
  if (originalRvfc)
    Object.defineProperty(
      HTMLVideoElement.prototype,
      "requestVideoFrameCallback",
      originalRvfc,
    );
  else
    delete (
      HTMLVideoElement.prototype as { requestVideoFrameCallback?: unknown }
    ).requestVideoFrameCallback;
  HTMLMediaElement.prototype.canPlayType = originalCanPlay;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Held first-frame callbacks: only a primed element (or a fired cb) is ready. */
const holdFrameCallbacks = () => {
  HTMLVideoElement.prototype.requestVideoFrameCallback = function (
    this: HTMLVideoElement,
    cb: VideoFrameRequestCallback,
  ) {
    frameCbs.push({
      el: this,
      cb: () => cb(0, {} as VideoFrameCallbackMetadata),
    });
    return frameCbs.length;
  };
};
/** Fires the base loop's held first-frame callback (mountHero option). */
const fireBase = (base: HTMLVideoElement) =>
  frameCbs.filter((f) => f.el === base).forEach((f) => f.cb());

const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));
/** Advances in 20 ms steps, letting fetches settle in between. */
const run = async (ms: number) => {
  for (let t = 0; t < ms; t += 20) {
    tick(20);
    await settle(1);
  }
};
const glance = () => {
  act(() => intentHeroReaction("glance-up"));
  act(() => requestHeroReaction("glance-up"));
};
const headphones = () => {
  act(() => heroHotspot("headphones", "intent"));
  act(() => intentHeroReaction("speaker"));
  act(() => heroHotspot("headphones", "visit"));
  act(() => requestHeroReaction("speaker"));
};
const variants = () => net.fetched().filter((id) => /^(s1a|t6)\./.test(id));
const phone = () => {
  act(() => heroHotspot("phone", "intent"));
  act(() => intentHeroReaction("phone"));
  act(() => heroHotspot("phone", "visit"));
  act(() => requestHeroReaction("phone"));
};
const bytes = (root: HTMLElement) => Number(root.dataset.bytes);

describe("HeroPlayer code split (change 1)", () => {
  it("lays the loop and every installed clip of the default crop in ONE layer of HERO_RECT's box, and the S5 clips in a second, wider layer, under a root that covers the composition (no stretching, one mask each)", async () => {
    const { container, root } = await mountHero(<HeroPlayer />);
    // The root has no box of its own any more (it covers the composition).
    expect(root).not.toHaveAttribute("style");
    const layers = [...root.children].filter((c) =>
      c.classList.contains("hero_layer"),
    );
    // One layer per distinct crop: HERO_RECT's, and S5's wider one (x144 y272
    // 640x448, hero-rects.json) after it, so the phone check paints over the loop.
    expect(layers).toHaveLength(2);
    const layer = layers[0] as HTMLElement;
    const wide = layers[1] as HTMLElement;
    expect(wide.dataset.rect).toBe("144,272,640,448");
    expect(wide.style.getPropertyValue("left")).toBe("10.0000%");
    expect(wide.style.getPropertyValue("top")).toBe("30.2222%");
    expect(wide.style.getPropertyValue("width")).toBe("44.4444%");
    expect(wide.style.getPropertyValue("height")).toBe("49.7778%");
    expect(
      [...wide.children].map((k) => (k as HTMLElement).dataset.clip),
    ).toEqual(Object.keys(ACTIONS).filter((id) => id.startsWith("s5.")));
    expect(layer.dataset.rect).toBe("176,272,464,576");
    // The exact box and feather the root itself had before (media.ts).
    expect(layer.style.getPropertyValue("left")).toBe("12.2222%");
    expect(layer.style.getPropertyValue("top")).toBe("30.2222%");
    expect(layer.style.getPropertyValue("width")).toBe("32.2222%");
    expect(layer.style.getPropertyValue("height")).toBe("64.0000%");
    expect(layer.style.getPropertyValue("--hero-feather-x")).toBe("2.586%");
    expect(layer.style.getPropertyValue("--hero-feather-y")).toBe("2.083%");
    // The loop and the 25 default-crop clips are its direct children, the 6
    // S5 clips are the wide layer's, with no box of their own: they fill
    // their layer (.hero_clip inset 0), exactly as before.
    const kids = [...layer.children] as HTMLElement[];
    expect(kids.map((k) => k.dataset.clip)).toEqual([
      "base",
      ...Object.keys(ACTIONS).filter((id) => !id.startsWith("s5.")),
    ]);
    for (const v of container.querySelectorAll("video"))
      expect(v.parentElement).toBe(
        v.dataset.clip?.startsWith("s5.") ? wide : layer,
      );
    for (const k of [
      ...kids,
      ...(wide.children as HTMLCollectionOf<HTMLElement>),
    ])
      expect(k).not.toHaveAttribute("style");
  });

  it("renders only the loop; the reactions chunk appends the 31 installed action clips (nod, 6 each of S1a, T6, S1b, T2, S5) after the first frame", async () => {
    const { container, root } = await mountHero(<HeroPlayer />);
    expect(root.dataset.state).toBe("live");
    expect(root.dataset.reactions).toBe("ready");
    const clips = [...container.querySelectorAll("video")].map(
      (v) => v.dataset.clip,
    );
    expect(clips).toEqual(["base", ...Object.keys(ACTIONS)]);
    // S1b, T2 and S5 (locked) are in; no action clip has a source yet.
    expect(clips).toHaveLength(32);
    for (const f of ["s1b", "t2", "s5"])
      expect(clips.filter((c) => c?.startsWith(`${f}.`))).toHaveLength(6);
    for (const id of Object.keys(ACTIONS)) {
      const v = clipEl(container, id);
      expect(v.preload).toBe("none");
      expect(v).not.toHaveAttribute("src");
      expect(v.querySelector("source")).toBeNull();
      expect(v.muted).toBe(true);
      expect(v).toHaveAttribute("playsinline");
      expect(v).toHaveAttribute("aria-hidden", "true");
      expect(v.controls).toBe(false);
    }
  });

  it("doesn't load the reactions chunk before the loop shows a frame", async () => {
    holdFrameCallbacks();
    const { root } = await mountHero(<HeroPlayer />); // base cb never fired
    expect(root.dataset.state).toBe("loading");
    expect(root.dataset.reactions).toBeUndefined();
    expect(net.fetched()).toEqual(["typing"]);
  });

  it("doesn't load the reactions chunk while frozen (F3 mount), and loads it on play", async () => {
    const { root, rerender } = await mountHero(<HeroPlayer frozen />);
    expect(root.dataset.reactions).toBeUndefined();
    rerender(<HeroPlayer />);
    await settle(6);
    expect(root.dataset.reactions).toBe("ready");
  });
});

describe("HeroPlayer per-clip bytes (change 2)", () => {
  it("fetches the loop once, as a blob, in the codec the browser can play", async () => {
    HTMLMediaElement.prototype.canPlayType = (t: string) =>
      t.includes("av01") ? "probably" : "maybe";
    const { root, base } = await mountHero(<HeroPlayer />);
    expect(net.calls.map((c) => [c.id, c.codec])).toEqual([["typing", "av1"]]);
    expect(base).toHaveAttribute("src", expect.stringMatching(/^blob:/));
    expect(bytes(root)).toBe(332_028);
  });

  it("an AV1 loop that won't decode falls back to H.264; the AV1 bytes stay charged", async () => {
    HTMLMediaElement.prototype.canPlayType = () => "probably";
    const { root, base } = await mountHero(<HeroPlayer />);
    act(() => {
      base.dispatchEvent(new Event("error"));
    });
    await settle(3);
    expect(net.calls.map((c) => c.codec)).toEqual(["av1", "h264"]);
    expect(bytes(root)).toBe(332_028 + H264.typing);
    expect(root.dataset.state).not.toBe("failed");
  });

  /* Review B1: a browser that says it can play AV1 but can't decode the
     file rejects play() with NotSupportedError AND fires `error` on the
     element, in either order. The fallback must win, not the failure. */
  const undecodable = (urls: () => string[]) => {
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      const src = this.getAttribute("src") ?? "";
      if (!urls().includes(src)) return Promise.resolve();
      // The rejection is handled first; the element's `error` comes a
      // task later (the order a real browser may use). As in a browser,
      // load() / a new src drops that pending event of the old resource.
      setImmediate(() => {
        if (this.getAttribute("src") === src)
          this.dispatchEvent(new Event("error"));
      });
      return Promise.reject(
        new DOMException(
          "The element has no supported sources.",
          "NotSupportedError",
        ),
      );
    };
  };
  const firstUrl = () =>
    (
      URL.createObjectURL as unknown as {
        mock: { results: { value: string }[] };
      }
    ).mock.results.map((r) => r.value);

  it("B1: AV1 that won't decode (play() rejects NotSupportedError first, error a task later) ends live on H.264; AV1 bytes wasted, blob revoked", async () => {
    HTMLMediaElement.prototype.canPlayType = () => "probably";
    undecodable(() => firstUrl().slice(0, 1)); // the AV1 typing blob
    const { root, base } = await mountHero(<HeroPlayer />);
    await settle(3);
    expect(net.calls.map((c) => [c.id, c.codec])).toEqual([
      ["typing", "av1"],
      ["typing", "h264"],
    ]);
    expect(root.dataset.state).toBe("live");
    expect(root.dataset.reactions).toBe("ready");
    expect(base).toHaveAttribute("src", firstUrl()[1]);
    expect(bytes(root)).toBe(332_028 + H264.typing);
    expect(root.dataset.wasted).toBe("332028");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(firstUrl()[0]);
  });

  it("B1: the same with `error` before the play() rejection: one fallback, live on H.264", async () => {
    HTMLMediaElement.prototype.canPlayType = () => "probably";
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      const src = this.getAttribute("src") ?? "";
      if (src !== firstUrl()[0]) return Promise.resolve();
      this.dispatchEvent(new Event("error"));
      return Promise.reject(new DOMException("no", "NotSupportedError"));
    };
    const { root } = await mountHero(<HeroPlayer />);
    await settle(3);
    expect(net.calls.map((c) => c.codec)).toEqual(["av1", "h264"]);
    expect(root.dataset.state).toBe("live");
    expect(bytes(root)).toBe(332_028 + H264.typing);
  });

  it("B1: when H.264 won't decode either, the player fails to the still (no third fetch)", async () => {
    HTMLMediaElement.prototype.canPlayType = () => "probably";
    undecodable(() => firstUrl());
    const { root } = await mountHero(<HeroPlayer />);
    await settle(3);
    expect(net.calls.map((c) => c.codec)).toEqual(["av1", "h264"]);
    expect(root.dataset.state).toBe("failed");
  });

  it("B1: a play() blocked for another reason (NotAllowedError, no media error) still fails as before", async () => {
    HTMLMediaElement.prototype.canPlayType = () => "probably";
    HTMLMediaElement.prototype.play = () =>
      Promise.reject(new DOMException("autoplay", "NotAllowedError"));
    const { root } = await mountHero(<HeroPlayer />);
    await settle(3);
    expect(net.calls.map((c) => c.codec)).toEqual(["av1"]);
    expect(root.dataset.state).toBe("failed");
  });

  it("a re-used variant replays from its blob: one fetch per clip per visit, charged once", async () => {
    const { root } = await mountHero(<HeroPlayer />);
    glance(); // ~f0 -> s1a.k36
    await run(3_500);
    expect(variants()).toEqual(["s1a.k36"]);
    // 36.0 s = cycle 2 f0: the next join is f36 again, past the cooldown.
    await run(36_000 - 3_500);
    glance();
    expect(root.dataset.reaction).toBe("glance-up:s1a.k36");
    await run(3_500);
    expect(variants()).toEqual(["s1a.k36"]);
    expect(bytes(root)).toBe(H264.typing + H264.s1aK36);
    expect(net.sent()).toBe(bytes(root));
  });

  it("the budget equals the bytes the network sent, across glances, the groove and the egg", async () => {
    const { root } = await mountHero(<HeroPlayer />);
    act(() => heroHotspot("queen-poster", "visit"));
    headphones();
    await run(4_000);
    for (let i = 0; i < 5; i++) {
      glance();
      await run(31_000);
    }
    expect(net.sent()).toBe(bytes(root));
    expect(bytes(root)).toBeLessThanOrEqual(CAP);
    // Never two fetches of one clip.
    expect(new Set(net.fetched()).size).toBe(net.fetched().length);
  });
});

/* Resize refreeze fix (Ari t1038s5660): the budget, the clip store and the
   loop source are per visit (page load), not per mount. The player
   unmounts when the window narrows below 1025 px or the scene leaves the
   page; a remount must re-use what the visit already has. */
describe("HeroPlayer remount in the same visit (visit-media.ts)", () => {
  it("re-uses the loop and a fetched reaction blob: no refetch, data-bytes not reset", async () => {
    const first = await mountHero(<HeroPlayer />);
    glance(); // s1a.k36
    await run(3_500);
    expect(net.fetched()).toEqual(["typing", "s1a.k36"]);
    const b = bytes(first.root);
    expect(b).toBe(H264.typing + H264.s1aK36);
    first.unmount();
    const again = await mountHero(<HeroPlayer />);
    expect(net.fetched()).toEqual(["typing", "s1a.k36"]);
    expect(bytes(again.root)).toBe(b);
    expect(again.root.dataset.fetches).toBe("2");
    expect(again.base).toHaveAttribute("src", expect.stringMatching(/^blob:/));
    await settle(2);
    const k36 = clipEl(again.container, "s1a.k36");
    expect(k36).toHaveAttribute("src", expect.stringMatching(/^blob:/));
    expect(k36.preload).toBe("auto");
    expect(net.sent()).toBe(b);
  });

  it("a reaction fetch still in flight at unmount is joined by the next mount, not repeated", async () => {
    const first = await mountHero(<HeroPlayer />);
    net.hold = true;
    await run(1_700); // the f36 join is due
    glance();
    expect(variants()).toEqual(["s1a.k36"]);
    first.unmount();
    const again = await mountHero(<HeroPlayer />);
    net.calls.filter((c) => !c.aborted).forEach((c) => c.resolve());
    await settle(3);
    expect(variants()).toEqual(["s1a.k36"]);
    expect(net.calls.some((c) => c.aborted)).toBe(false);
    expect(clipEl(again.container, "s1a.k36")).toHaveAttribute(
      "src",
      expect.stringMatching(/^blob:/),
    );
    expect(bytes(again.root)).toBe(H264.typing + H264.s1aK36);
    expect(net.sent()).toBe(bytes(again.root));
  });

  it("the per-visit cap spans remounts: never more than 5 hotspot variants, sent bytes <= 1,224,704 (the H.264 cap)", async () => {
    for (let i = 0; i < 6; i++) {
      const m = await mountHero(<HeroPlayer />);
      // Past the 30 s cooldown (it now spans remounts, hero polish), and a
      // different join each time.
      tick(31_000 + i * 3_000);
      glance();
      await run(4_000);
      m.unmount();
    }
    const last = await mountHero(<HeroPlayer />);
    expect(variants().length).toBeLessThanOrEqual(5);
    expect(new Set(net.fetched()).size).toBe(net.fetched().length);
    expect(net.sent()).toBe(bytes(last.root));
    expect(net.sent()).toBeLessThanOrEqual(CAP);
    // The egg nod still fits beside them.
    act(() => heroHotspot("queen-poster", "visit"));
    act(() => heroHotspot("headphones", "intent"));
    expect(net.fetched()).toContain("nod.k180");
    expect(net.sent()).toBeLessThanOrEqual(CAP);
  });

  it("a reaction fetch in flight at unmount that fails after the remount is not fetched again (review2 S1)", async () => {
    const first = await mountHero(<HeroPlayer />);
    net.hold = true;
    await run(1_700);
    glance();
    expect(variants()).toEqual(["s1a.k36"]);
    first.unmount();
    const again = await mountHero(<HeroPlayer />);
    net.partial = (c) =>
      c.id === "s1a.k36" ? { bytes: 0, end: "error" } : undefined;
    net.calls.filter((c) => !c.aborted).forEach((c) => c.resolve());
    await settle(3);
    // The failed clip is refunded to what arrived (0 B) and the remounted
    // root shows it straight away, before anything else syncs.
    expect(bytes(again.root)).toBe(net.sent());
    net.hold = false;
    net.partial = () => undefined;
    glance();
    await run(3_500);
    expect(variants()).toEqual(["s1a.k36"]);
    expect(net.sent()).toBe(bytes(again.root));
  });

  it("a reaction clip that failed earlier in the visit is not fetched again after a remount", async () => {
    net.fail = (c) => (c.id === "s1a.k36" ? 404 : undefined);
    const view = await mountHero(<HeroPlayer />);
    glance(); // s1a.k36: 404
    await run(3_500);
    expect(variants()).toEqual(["s1a.k36"]);
    view.unmount();
    const again = await mountHero(<HeroPlayer />);
    glance(); // the f36 join again on the new mount's clock
    await run(3_500);
    expect(variants()).toEqual(["s1a.k36"]);
    expect(again.root.dataset.shown).toBe("base");
    expect(net.sent()).toBe(H264.typing);
  });

  it("after an AV1 -> H.264 fallback a remount stays on H.264 (no second AV1 or H.264 fetch)", async () => {
    HTMLMediaElement.prototype.canPlayType = () => "probably";
    const first = await mountHero(<HeroPlayer />);
    act(() => {
      first.base.dispatchEvent(new Event("error"));
    });
    await settle(3);
    expect(net.calls.map((c) => c.codec)).toEqual(["av1", "h264"]);
    first.unmount();
    const again = await mountHero(<HeroPlayer />);
    expect(net.calls.map((c) => c.codec)).toEqual(["av1", "h264"]);
    expect(bytes(again.root)).toBe(332_028 + H264.typing);
    expect(again.root.dataset.wasted).toBe("332028");
  });

  it("a loop download that failed while unmounted falls back on the next mount; its bytes stay charged once", async () => {
    HTMLMediaElement.prototype.canPlayType = () => "probably";
    net.hold = true;
    const view = render(<HeroPlayer />);
    await settle(2);
    expect(net.calls.map((c) => c.codec)).toEqual(["av1"]);
    view.unmount();
    net.partial = (c) =>
      c.id === "typing" && c.codec === "av1"
        ? { bytes: 1_000, end: "error" }
        : undefined;
    net.calls[0].resolve();
    await settle(3);
    net.hold = false;
    const again = await mountHero(<HeroPlayer />);
    expect(net.calls.map((c) => c.codec)).toEqual(["av1", "h264"]);
    expect(bytes(again.root)).toBe(1_000 + H264.typing);
    expect(again.root.dataset.wasted).toBe("1000");
    expect(net.sent()).toBe(bytes(again.root));
  });
});

describe("HeroPlayer replaced reaction is never fetched (change 3)", () => {
  it(`a queued glance is fetched only ${FETCH_LEAD_FRAMES} frames before its join`, async () => {
    const { root } = await mountHero(<HeroPlayer />);
    glance(); // ~f0 -> s1a.k36 at 3 s
    expect(root.dataset.reaction).toBe("glance-up:s1a.k36");
    expect(variants()).toEqual([]);
    await run(1_400); // f16.8: 19 frames out, not due
    expect(variants()).toEqual([]);
    await run(200); // f19: due
    expect(variants()).toEqual(["s1a.k36"]);
    expect(bytes(root)).toBe(H264.typing + H264.s1aK36);
  });

  it("poster then headphones: the replaced glance is never fetched; only the nod and T6", async () => {
    const { root } = await mountHero(<HeroPlayer />);
    act(() => heroHotspot("queen-poster", "intent"));
    glance(); // s1a.k36 queued, not fetched
    act(() => heroHotspot("queen-poster", "visit"));
    await run(100);
    headphones(); // replaces the glance with t6.k36 (newest wins)
    expect(root.dataset.reaction).toBe("speaker:t6.k36");
    await run(3_200);
    expect(net.fetched()).toEqual(["typing", "nod.k180", "t6.k36"]);
    expect(root.dataset.aborted).toBeUndefined();
    expect(bytes(root)).toBe(H264.typing + H264.nod + H264.t6K36);
  });

  it("a replaced glance whose fetch is in flight is aborted and costs only what arrived", async () => {
    const { root } = await mountHero(<HeroPlayer />);
    net.hold = true;
    await run(1_700); // f20.4: the f36 join is due
    glance();
    expect(variants()).toEqual(["s1a.k36"]);
    const s1a = net.calls.find((c) => c.id === "s1a.k36")!;
    headphones(); // f20, before the J-4 lock: replaces the glance
    expect(root.dataset.reaction).toBe("speaker:t6.k36");
    expect(s1a.aborted).toBe(true);
    expect(root.dataset.aborted).toBe("1");
    net.calls.filter((c) => !c.aborted).forEach((c) => c.resolve());
    await settle(3);
    // Nothing of the glance arrived: charged 0; only T6 is charged.
    expect(bytes(root)).toBe(H264.typing + H264.t6K36);
    expect(net.sent()).toBe(H264.typing + H264.t6K36);
    expect(root.dataset.wasted).toBe("0");
  });

  it("the replaced glance doesn't count against the 3-variant limit", async () => {
    const { root } = await mountHero(<HeroPlayer />);
    act(() => heroHotspot("queen-poster", "visit"));
    glance();
    headphones(); // glance replaced; t6.k36 + the nod
    await run(34_000);
    glance(); // variant 2
    await run(34_000);
    glance(); // variant 3: still affordable beside the egg nod
    expect(root.dataset.reaction).not.toMatch(/budget/);
    await run(4_000);
    expect(variants()).toHaveLength(3);
    expect(variants()[0]).toBe("t6.k36");
    expect(bytes(root)).toBeLessThanOrEqual(CAP);
  });

  it("keeps the lock window: headphones within 4 frames of the glance's join get no groove", async () => {
    const { root } = await mountHero(<HeroPlayer />);
    await run(1_700);
    glance(); // s1a.k36, fetched (due)
    await run(1_100); // f33 >= J-4
    headphones();
    expect(root.dataset.reaction).toBe("speaker:locked");
    await run(500);
    expect(variants()).toEqual(["s1a.k36"]);
  });

  it("keeps the 6 s spacing: a groove right after a glance waits for f108", async () => {
    const { root } = await mountHero(<HeroPlayer />);
    glance(); // plays at f36 (3 s)
    await run(3_400); // f40.8
    act(() => intentHeroReaction("speaker"));
    act(() => requestHeroReaction("speaker"));
    expect(root.dataset.reaction).toBe("speaker:t6.k108");
    await run(4_000); // f88.8: 19 frames out, not due yet
    expect(variants()).toEqual(["s1a.k36"]);
    await run(200);
    expect(variants()).toEqual(["s1a.k36", "t6.k108"]);
  });
});

describe("HeroPlayer 6 s spacing is frame-stable (live-review S1)", () => {
  // Live preview 2c3acaf: a groove asked for within 6 s of a glance kept
  // re-planning between t6.k108 and t6.k144 tick by tick (the gap was
  // measured from the glance's sub-frame tick time), so its fetch was started
  // and aborted up to 13 times and an accepted groove could be dropped. The
  // mount offsets shift every rAF tick's sub-frame phase against the clock.
  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])(
    "mount offset %i ms: one t6.k108 fetch, no abort, and the groove plays at f108",
    async (offset) => {
      tick(offset);
      const { root, container } = await mountHero(<HeroPlayer />);
      for (const id of Object.keys(ACTIONS))
        Object.defineProperty(clipEl(container, id), "readyState", {
          get: () => 4,
        });
      // Every clip takes 400 ms to arrive (a real link), so a re-plan that
      // abandons an in-flight fetch shows up as an abort.
      net.hold = true;
      const age = new Map<object, number>();
      const shown = new Set<string>();
      const advance = async (ms: number) => {
        for (let i = 0; i < ms; i += 20) {
          tick(20);
          for (const c of net.calls) {
            if (c.aborted) continue;
            const a = (age.get(c) ?? 0) + 20;
            age.set(c, a);
            if (a >= 400) c.resolve();
          }
          await settle(1);
          shown.add(root.dataset.shown ?? "");
        }
      };
      await advance(400); // the loop arrives
      glance(); // s1a.k36, starts at f36 (3 s)
      await advance(3_000); // ~f41
      act(() => intentHeroReaction("speaker"));
      act(() => requestHeroReaction("speaker"));
      expect(root.dataset.reaction).toBe("speaker:t6.k108");
      await advance(9_000);
      expect(variants()).toEqual(["s1a.k36", "t6.k108"]);
      expect(net.calls.filter((c) => c.aborted)).toEqual([]);
      expect(root.dataset.aborted).toBeUndefined();
      expect(root.dataset.wasted).toBe("0");
      expect(root.dataset.fetches).toBe("3");
      expect(shown).toContain("t6.k108");
      expect(shown).not.toContain("t6.k144");
      expect(bytes(root)).toBe(net.sent());
    },
  );
});

describe("HeroPlayer intents and requests (M3)", () => {
  it("fetches only the typing loop until a reaction is due", async () => {
    const { root } = await mountHero(<HeroPlayer />);
    await run(100);
    expect(net.fetched()).toEqual(["typing"]);
    for (const id of ["phone", "sip"] as const) {
      act(() => intentHeroReaction(id));
      act(() => requestHeroReaction(id));
    }
    await run(2_000);
    expect(net.fetched()).toEqual(["typing"]);
    expect(bytes(root)).toBe(H264.typing);
  });

  it("design A: a headphones request fetches ONLY the T6 variant for its join, once", async () => {
    const { root } = await mountHero(<HeroPlayer />);
    headphones();
    expect(root).toHaveAttribute("data-reaction", "speaker:t6.k36");
    await run(2_000);
    act(() => requestHeroReaction("speaker")); // already queued: no refetch
    await run(500);
    expect(variants()).toEqual(["t6.k36"]);
    expect(bytes(root)).toBe(H264.typing + H264.t6K36);
  });

  it("while frozen, intents and requests fetch nothing", async () => {
    const { rerender } = await mountHero(<HeroPlayer />);
    rerender(<HeroPlayer frozen />);
    glance();
    headphones();
    act(() => intentHeroReaction("phone"));
    await settle(2);
    expect(net.fetched()).toEqual(["typing"]);
  });
});

describe("HeroPlayer S5 phone check (locked, Ari t1109u: FEATURE_HERO_S5_PHONE on by default, kill switch 0/false/off/no)", () => {
  it("with the flag on, a phone hover plays ONLY the S5 variant for its join (s5.k36 at the start), fetched once, at the wide crop layer, inside the visit budget", async () => {
    const { container, root } = await mountHero(<HeroPlayer s5Phone />);
    phone();
    expect(root).toHaveAttribute("data-reaction", "phone:s5.k36");
    await run(2_000);
    act(() => requestHeroReaction("phone")); // already queued: no refetch
    await run(500);
    expect(net.fetched().filter((id) => id.startsWith("s5."))).toEqual([
      "s5.k36",
    ]);
    expect(net.fetched()).toEqual(["typing", "s5.k36"]);
    expect(bytes(root)).toBe(H264.typing + H264.s5K36);
    expect(bytes(root)).toBeLessThanOrEqual(CAP);
    const v = clipEl(container, "s5.k36");
    expect(v.parentElement).toHaveAttribute("data-rect", "144,272,640,448");
    expect(v.parentElement).not.toBe(clipEl(container, "base").parentElement);
  });

  it("the S5 clip is cut in at its own join f36 and is shown on the wide layer", async () => {
    const { container, root } = await mountHero(<HeroPlayer s5Phone />);
    for (const id of Object.keys(ACTIONS))
      Object.defineProperty(clipEl(container, id), "readyState", {
        get: () => 4,
      });
    phone();
    let shownAt = -1;
    for (let ms = 0; ms < 4_000 && shownAt < 0; ms += 20) {
      tick(20);
      await settle(1);
      if (root.dataset.shown === "s5.k36") shownAt = ms;
    }
    const v = clipEl(container, "s5.k36");
    expect(v).toHaveAttribute("src", expect.stringMatching(/^blob:/));
    expect(shownAt).toBeGreaterThan(2_900); // on the f36 join (3 s) ...
    expect(shownAt).toBeLessThan(3_100);
    expect(v.parentElement).toHaveAttribute("data-rect", "144,272,640,448");
  });

  it("kill switch: with the flag off (s5Phone false, FEATURE_HERO_S5_PHONE=0) a phone hover, intent or request fetches nothing and plays nothing", async () => {
    const { root } = await mountHero(<HeroPlayer s5Phone={false} />);
    phone();
    await run(2_000);
    expect(net.fetched()).toEqual(["typing"]);
    expect(root.dataset.reaction).toBeUndefined();
    expect(bytes(root)).toBe(H264.typing);
  });

  it("after a glance and the speaker, a phone hover still fits the visit budget and the nod stays affordable", async () => {
    const { root } = await mountHero(<HeroPlayer s5Phone />);
    glance();
    await run(4_500);
    headphones();
    await run(8_000);
    phone();
    await run(12_000);
    expect(net.fetched().map((id) => id.split(".")[0])).toEqual([
      "typing",
      "s1a",
      "t6",
      "s5",
    ]);
    expect(bytes(root)).toBeLessThanOrEqual(CAP);
    expect(bytes(root)).toBe(net.sent());
  });

  it("wired through the DOM: hovering the phone hotspot past the 250 ms dwell plays S5 with the flag on, and nothing with it off", async () => {
    const hover = async (on: boolean) => {
      window.matchMedia = ((q: string) =>
        ({
          matches: true,
          media: q,
        }) as MediaQueryList) as typeof window.matchMedia;
      const { container, unmount } = render(
        <div className="scene_frame">
          <a className="scene_hit" href="/contact" data-object="phone">
            <span>Contact (phone)</span>
          </a>
          <HeroPlayer s5Phone={on} />
        </div>,
      );
      const root = container.querySelector<HTMLElement>(".hero")!;
      const base = container.querySelector<HTMLVideoElement>(
        'video[data-clip="base"]',
      )!;
      Object.defineProperty(base, "readyState", {
        configurable: true,
        get: () => 4,
      });
      for (let i = 0; i < 40 && root.dataset.reactions !== "ready"; i++)
        await settle(1);
      container.querySelector("[data-object=phone] span")!.dispatchEvent(
        new PointerEvent("pointerover", {
          bubbles: true,
          pointerType: "mouse",
        }),
      );
      await run(2_500);
      const fetched = net.fetched();
      unmount();
      return fetched;
    };
    const off = await hover(false);
    expect(off).toEqual(["typing"]);
    net.calls.length = 0;
    resetHeroVisitForTests();
    const on = await hover(true);
    expect(on.filter((id) => id.startsWith("s5."))).toHaveLength(1);
  });
});

describe("HeroPlayer E2 egg (M4)", () => {
  it("fetches the nod only once the poster -> headphones sequence is under way", async () => {
    await mountHero(<HeroPlayer />);
    act(() => heroHotspot("headphones", "intent")); // no poster visit yet
    expect(net.fetched()).toEqual(["typing"]);
    act(() => heroHotspot("queen-poster", "visit"));
    expect(net.fetched()).toEqual(["typing"]);
    act(() => heroHotspot("headphones", "intent"));
    expect(net.fetched()).toEqual(["typing", "nod.k180"]);
  });

  it("does nothing after leaving the hero", async () => {
    await mountHero(<HeroPlayer />);
    act(() => heroHotspot("queen-poster", "visit"));
    act(() => heroHotspot("", "leave"));
    act(() => heroHotspot("headphones", "intent"));
    act(() => heroHotspot("headphones", "visit"));
    expect(net.fetched()).toEqual(["typing"]);
  });

  it("poster then headphones plays T6 at its join and the nod at the next f180 after it", async () => {
    const { root, container } = await mountHero(<HeroPlayer />);
    // Every clip comes up at once (no held frame callbacks in happy-dom).
    for (const id of Object.keys(ACTIONS))
      Object.defineProperty(clipEl(container, id), "readyState", {
        get: () => 4,
      });
    act(() => heroHotspot("queen-poster", "visit"));
    headphones();
    const seen = new Set<string>();
    for (let ms = 0; ms < 16_000; ms += 20) {
      tick(20);
      await settle(1);
      seen.add(root.dataset.shown ?? "");
    }
    expect(seen).toEqual(new Set(["base", "t6.k36", "nod.k180"]));
  });
});

describe("HeroPlayer rotation prefetch flag (FEATURE_HERO_ROTATION_PREFETCH)", () => {
  // Draft rotation [null, "nod.k180", "s1b.k72", null]: the nod's clip starts at
  // 33 s (cycle 1, f180), so the 6 s look-ahead fetches it from 27 s.
  it("off (default): the rotation never fetches or plays an unfetched clip", async () => {
    const play = vi.fn(() => Promise.resolve());
    HTMLMediaElement.prototype.play = play as () => Promise<void>;
    const { container } = await mountHero(<HeroPlayer />);
    tick(40_000);
    expect(net.fetched()).toEqual(["typing"]);
    expect(play.mock.contexts).not.toContain(clipEl(container, "nod.k180"));
  });

  it("on, with the nod slot (FEATURE_HERO_ROTATION_NOD): the rotation buffers the nod 6 s ahead", async () => {
    await mountHero(<HeroPlayer rotationPrefetch rotationNod />);
    tick(25_000);
    expect(net.fetched()).toEqual(["typing"]);
    tick(3_000);
    expect(net.fetched()).toEqual(["typing", "nod.k180"]);
  });

  it("on, default rotation (no nod, review N1): only the S1b bounce (cycle 2, f72) is buffered, 6 s ahead", async () => {
    await mountHero(<HeroPlayer rotationPrefetch />);
    tick(35_000); // the bounce starts at 2 * 18 + 6 = 42 s
    expect(net.fetched()).toEqual(["typing"]);
    tick(45_000);
    expect(net.fetched()).toEqual(["typing", "s1b.k72"]);
  });
});

describe("HeroPlayer S1b bounce in a full visit (visit budget raised 6 Dec 2026)", () => {
  // typing + S1a glance + T6 groove + the egg nod + T2 doze are all fetched
  // before the bounce's look-ahead (cycle 2, 6 s ahead of 42 s). At the old
  // 970 KiB (993,280 B) H.264 cap that left 6,437 B and the bounce was
  // refused; at 1196 KiB it is fetched, shown and charged inside the cap.
  it("typing, S1a, T6, the nod and T2 are all fetched, then the rotation preloads and plays S1b.k72, charged inside the cap, never refused", async () => {
    const { root, container } = await mountHero(
      <HeroPlayer rotationPrefetch />,
    );
    // Every clip comes up at once (no held frame callbacks in happy-dom).
    for (const id of Object.keys(ACTIONS))
      Object.defineProperty(clipEl(container, id), "readyState", {
        get: () => 4,
      });
    glance();
    await run(8_000);
    act(() => heroHotspot("queen-poster", "visit"));
    headphones();
    await run(10_000);
    act(() => intentHeroReaction("doze"));
    act(() => requestHeroReaction("doze"));
    await run(6_000);
    const before = net.fetched();
    expect(before.filter((id) => /^s1a\./.test(id))).toHaveLength(1);
    expect(before.filter((id) => /^t6\./.test(id))).toHaveLength(1);
    expect(before).toContain("nod.k180");
    expect(before.filter((id) => /^t2\./.test(id))).toHaveLength(1);
    expect(before).not.toContain("s1b.k72");
    const spentBefore = bytes(root);
    // The old cap would have left no room for the bounce here.
    expect(spentBefore + 107_407).toBeGreaterThan(993_280);
    const seen = new Set<string>();
    for (let ms = 0; ms < 40_000; ms += 20) {
      tick(20);
      await settle(1);
      seen.add(root.dataset.shown ?? "");
    }
    expect(net.fetched()).toContain("s1b.k72"); // preloaded, not refused
    expect(seen).toContain("s1b.k72"); // and it plays
    expect(new Set(net.fetched()).size).toBe(net.fetched().length);
    expect(bytes(root)).toBeLessThanOrEqual(CAP);
    expect(net.sent()).toBe(bytes(root));
  });

  it("with the prefetch switched off (FEATURE_HERO_ROTATION_PREFETCH=0) the bounce is never fetched", async () => {
    const { root } = await mountHero(<HeroPlayer rotationPrefetch={false} />);
    const seen = new Set<string>();
    for (let ms = 0; ms < 60_000; ms += 20) {
      tick(20);
      await settle(1);
      seen.add(root.dataset.shown ?? "");
    }
    expect(net.fetched()).toEqual(["typing"]);
    expect(seen).not.toContain("s1b.k72");
  });
});

describe("HeroPlayer stale first-frame callback (review finding 5)", () => {
  let hidden = false;
  beforeEach(() => {
    hidden = false;
    vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    holdFrameCallbacks();
  });
  const hideShow = () => {
    hidden = true;
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    hidden = false;
    act(() => document.dispatchEvent(new Event("visibilitychange")));
  };
  const mountNod = async () => {
    const r = await mountHero(<HeroPlayer rotationPrefetch rotationNod />, {
      firstFrame: fireBase,
    });
    return { ...r, nod: clipEl(r.container, "nod.k180") };
  };

  // Rotation nod slot (both flags on) cuts in at cycle 1 f180 = 33 s. The
  // clip is prepared at i60 (prepare #1, its first-frame callback pending),
  // the tab is hidden (release) and shown again inside the enter window, so
  // the same clip is prepared again (#2). Prepare #1's late callback must not
  // mark #2 ready: only #2's own first frame may show the nod.
  it("an old prepare's callback cannot mark a newer prepare ready", async () => {
    const { root, nod } = await mountNod();
    const nodCbs = () => frameCbs.filter((f) => f.el === nod);
    tick(27_100);
    await settle(2); // the nod's blob is attached
    tick(32_900 - 27_100);
    for (let i = 0; i < 40 && nodCbs().length === 0; i++) {
      tick(20);
      await settle(1);
    }
    expect(nodCbs()).toHaveLength(1);
    expect(root.dataset.shown).toBe("base");
    hideShow();
    tick(20);
    await settle(1);
    expect(nodCbs()).toHaveLength(2);
    act(() => nodCbs()[0].cb()); // stale
    tick(20);
    expect(root.dataset.shown).toBe("base");
    act(() => nodCbs()[1].cb());
    tick(20);
    expect(root.dataset.shown).toBe("nod.k180");
  });

  it("a stale prepare play() rejection cannot release a newer prepare", async () => {
    const { root, nod } = await mountNod();
    tick(27_100);
    await settle(2);
    let rejectOld!: (e: Error) => void;
    const play = vi.spyOn(nod, "play").mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          rejectOld = reject;
        }),
    );
    tick(33_020 - 27_100);
    await settle(1);
    expect(play).toHaveBeenCalledTimes(1);
    hideShow();
    tick(20);
    await settle(1);
    const cb = frameCbs.filter((f) => f.el === nod);
    expect(cb).toHaveLength(1);
    act(() => cb[0].cb());
    tick(20);
    expect(root.dataset.shown).toBe("nod.k180");
    await act(async () => rejectOld(new Error("old prepare failed late")));
    tick(40);
    expect(play).toHaveBeenCalledTimes(2);
    expect(root.dataset.shown).toBe("nod.k180");
  });

  it("a stale unpause play() rejection cannot release a newer prepare", async () => {
    const { root, nod, rerender } = await mountNod();
    tick(27_100);
    await settle(2);
    tick(33_020 - 27_100);
    await settle(1);
    const cb = frameCbs.filter((f) => f.el === nod);
    expect(cb).toHaveLength(1);
    act(() => cb[0].cb());
    tick(20);
    expect(root.dataset.shown).toBe("nod.k180");
    let rejectResume!: (e: Error) => void;
    const play = vi.spyOn(nod, "play").mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          rejectResume = reject;
        }),
    );
    rerender(<HeroPlayer rotationPrefetch rotationNod frozen />);
    rerender(<HeroPlayer rotationPrefetch rotationNod />);
    expect(play).toHaveBeenCalledTimes(1);
    hideShow();
    tick(20);
    await settle(1);
    const newer = frameCbs.filter((f) => f.el === nod);
    expect(newer).toHaveLength(2);
    act(() => newer[1].cb());
    tick(20);
    expect(root.dataset.shown).toBe("nod.k180");
    await act(async () => rejectResume(new Error("old resume failed late")));
    tick(40);
    expect(play).toHaveBeenCalledTimes(2);
    expect(root.dataset.shown).toBe("nod.k180");
  });
});

describe("HeroPlayer glance: plan before fetch (review N1)", () => {
  beforeEach(holdFrameCallbacks);
  const mount = () => mountHero(<HeroPlayer />, { firstFrame: fireBase });

  it("hovers during the 30 s cooldown fetch nothing; after it, the next variant", async () => {
    const { root } = await mount();
    glance(); // ~f0 -> s1a.k36, starts at f36 (3 s)
    await run(4_000);
    expect(variants()).toEqual(["s1a.k36"]);
    for (let i = 0; i < 12; i++) {
      glance(); // every ~2.4 s until ~32 s: all inside the cooldown
      expect(root.dataset.reaction).toBe("glance-up:cooldown");
      tick(2_400);
    }
    expect(variants()).toEqual(["s1a.k36"]);
    tick(1_500); // ~34.3 s > 3 s + 30 s
    glance();
    await run(3_000);
    expect(variants()).toHaveLength(2);
  });

  it("a request in the last tick of frame J-4 locks the planned join: exactly one clip (review R1)", async () => {
    const { root } = await mount();
    tick(2_740); // abs 32.88: frame 32 = J-4 for the f36 join
    glance();
    expect(root.dataset.reaction).toBe("glance-up:s1a.k36");
    expect(variants()).toEqual(["s1a.k36"]); // due: fetched at once
    for (let i = 0; i < 10; i++) tick(20);
    await run(2_000);
    expect(variants()).toEqual(["s1a.k36"]);
  });

  it("repeated glances stop at 5 variants (H.264 sizes, 1196 KiB cap) and the egg nod still fits", async () => {
    const { root } = await mount();
    for (let i = 0; i < 6; i++) {
      glance();
      await run(33_500); // past each glance's cooldown
    }
    expect(variants()).toHaveLength(5);
    expect(root.dataset.reaction).toBe("glance-up:budget");
    const b = bytes(root);
    expect(b).toBeLessThanOrEqual(CAP - H264.nod);
    act(() => heroHotspot("queen-poster", "visit"));
    act(() => heroHotspot("headphones", "intent"));
    expect(net.fetched()).toContain("nod.k180");
    expect(bytes(root)).toBe(b + H264.nod);
    expect(bytes(root)).toBeLessThanOrEqual(CAP);
  });

  it("a warmed S1a element paused on its first frame cuts in on its join with no new decode", async () => {
    const { root, container } = await mount();
    const k36 = clipEl(container, "s1a.k36");
    Object.defineProperty(k36, "readyState", { get: () => 2 });
    Object.defineProperty(k36, "seeking", { get: () => false });
    Object.defineProperty(k36, "paused", { get: () => true });
    let t = 0;
    let seeks = 0;
    Object.defineProperty(k36, "currentTime", {
      get: () => t,
      set: (v: number) => {
        t = v;
        seeks++;
      },
    });
    glance();
    let shownAt = -1;
    for (let ms = 0; ms < 3_400 && shownAt < 0; ms += 20) {
      tick(20);
      await settle(1);
      if (root.dataset.shown === "s1a.k36") shownAt = ms;
    }
    expect(root.dataset.primed).toBe("s1a.k36");
    expect(shownAt).toBeGreaterThan(2_900); // on the f36 join (3 s) ...
    expect(shownAt).toBeLessThan(3_100);
    // ... with no re-seek: the only seek is the warm pool's, to frame 0.
    expect(t).toBeCloseTo(0.5 / 12);
    expect(seeks).toBe(1);
  });

  it("not primed (nothing decoded yet): waits for its own first frame", async () => {
    const { root } = await mount();
    glance();
    await run(3_100);
    expect(root.dataset.primed).toBe("");
    expect(root.dataset.shown).toBe("base");
  });
});

/* Review R1: an AV1 base loop that fails to LOAD (404, network error)
   falls back to H.264 like a decode failure, as base 7c6ea46 did natively
   with <source>. A reaction clip that fails to load is refunded and
   skipped; the loop keeps playing. */
describe("HeroPlayer load failures (review R1)", () => {
  const av1Typing = (c: { id: string; codec: string }) =>
    c.id === "typing" && c.codec === "av1";

  it.each([404, "network"] as const)(
    "AV1 loop answered with %s -> live on H.264, nothing wasted",
    async (failure) => {
      HTMLMediaElement.prototype.canPlayType = () => "probably";
      net.fail = (c) => (av1Typing(c) ? failure : undefined);
      const { root, base } = await mountHero(<HeroPlayer />);
      await settle(3);
      expect(net.calls.map((c) => [c.id, c.codec])).toEqual([
        ["typing", "av1"],
        ["typing", "h264"],
      ]);
      expect(root.dataset.state).toBe("live");
      expect(root.dataset.reactions).toBe("ready");
      expect(base).toHaveAttribute("src", expect.stringMatching(/^blob:/));
      expect(root.dataset.wasted).toBe("0");
      expect(bytes(root)).toBe(H264.typing);
    },
  );

  it("both loop files fail to load -> the still (failed), no third fetch", async () => {
    HTMLMediaElement.prototype.canPlayType = () => "probably";
    net.fail = (c) => (c.id === "typing" ? 404 : undefined);
    const { root } = await mountHero(<HeroPlayer />);
    await settle(3);
    expect(net.calls.map((c) => c.codec)).toEqual(["av1", "h264"]);
    expect(root.dataset.state).toBe("failed");
  });

  it("a reaction clip that fails to load is refunded and never shown; the loop keeps playing", async () => {
    net.fail = (c) => (c.id.startsWith("s1a.") ? 404 : undefined);
    const { root } = await mountHero(<HeroPlayer />);
    glance();
    await run(4_000);
    expect(variants()).toEqual(["s1a.k36"]);
    expect(root.dataset.state).toBe("live");
    expect(root.dataset.shown).toBe("base");
    expect(bytes(root)).toBe(H264.typing);
  });
});

/* REVIEW-3 N1 (test gap): a reaction clip that received part of its body
   before failing or being aborted is charged exactly the bytes that
   arrived (budget.refund down to store.received), not 0 and not the clip. */
describe("HeroPlayer partial-download refunds (REVIEW-3 N1)", () => {
  it("a reaction clip whose body fails after 40,000 B is charged exactly 40,000 B and never shown", async () => {
    net.partial = (c) =>
      c.id.startsWith("s1a.") ? { bytes: 40_000, end: "error" } : undefined;
    const { root } = await mountHero(<HeroPlayer />);
    glance();
    await run(4_000);
    expect(variants()).toEqual(["s1a.k36"]);
    expect(root.dataset.state).toBe("live");
    expect(root.dataset.shown).toBe("base");
    expect(bytes(root)).toBe(H264.typing + 40_000);
    expect(root.dataset.wasted).toBe("40000");
    expect(bytes(root)).toBe(net.sent());
  });

  it("a replaced glance aborted after 30,000 B arrived is charged exactly 30,000 B", async () => {
    net.partial = (c) =>
      c.id === "s1a.k36" ? { bytes: 30_000, end: "stall" } : undefined;
    const { root } = await mountHero(<HeroPlayer />);
    await run(1_700); // f20.4: the f36 join is due
    glance();
    await settle(3); // the first 30,000 B of the glance arrive
    expect(variants()).toEqual(["s1a.k36"]);
    headphones(); // f20, before the J-4 lock: replaces the glance
    expect(root.dataset.reaction).toBe("speaker:t6.k36");
    expect(root.dataset.aborted).toBe("1");
    await settle(3);
    expect(bytes(root)).toBe(H264.typing + H264.t6K36 + 30_000);
    expect(root.dataset.wasted).toBe("30000");
    expect(bytes(root)).toBe(net.sent());
  });
});

/* Review R3: the adaptive lead's wiring (N1). The clip store times each
   download; the harness simulates the link per clip. */
describe("HeroPlayer adaptive fetch lead wiring (review N1/R3)", () => {
  const slow = { bps: 700_000, ttfbMs: 270 };
  const fast = { bps: 20_000_000, ttfbMs: 10 };
  const setConnection = (c: object | undefined) =>
    Object.defineProperty(navigator, "connection", {
      configurable: true,
      get: () => c,
    });
  afterEach(() => setConnection(undefined));

  it("a slow base-loop download lengthens the lead (host.link feeds the engine)", async () => {
    net.timeLinks((c) => (c.id === "typing" ? slow : fast));
    const { root } = await mountHero(<HeroPlayer />);
    headphones();
    expect(root.dataset.linkKbps).toBe("700");
    expect(Number(root.dataset.fetchLead)).toBeGreaterThan(FETCH_LEAD_FRAMES);
  });

  it("takes the SLOWEST estimate: a fast NetInfo downlink doesn't hide a slow loop download", async () => {
    setConnection({ effectiveType: "4g", downlink: 10, rtt: 50 });
    net.timeLinks((c) => (c.id === "typing" ? slow : fast));
    const { root } = await mountHero(<HeroPlayer />);
    headphones();
    expect(root.dataset.linkKbps).toBe("700");
    expect(Number(root.dataset.fetchLead)).toBeGreaterThan(FETCH_LEAD_FRAMES);
  });

  it("a slow NetInfo downlink wins over a fast loop download", async () => {
    setConnection({ effectiveType: "4g", downlink: 0.7, rtt: 270 });
    net.timeLinks(() => fast);
    const { root } = await mountHero(<HeroPlayer />);
    headphones();
    expect(root.dataset.linkKbps).toBe("700");
    expect(Number(root.dataset.fetchLead)).toBeGreaterThan(FETCH_LEAD_FRAMES);
  });

  it("a fast loop and no other estimate keep the 18-frame minimum", async () => {
    net.timeLinks(() => fast);
    const { root } = await mountHero(<HeroPlayer />);
    headphones();
    expect(root.dataset.fetchLead).toBe(String(FETCH_LEAD_FRAMES));
  });

  it("a downloaded reaction clip updates the estimate: a slow first clip lengthens the next clip's lead", async () => {
    net.timeLinks((c) => (c.id.startsWith("s1a.") ? slow : fast));
    const { root } = await mountHero(<HeroPlayer />);
    glance();
    expect(root.dataset.fetchLead).toBe(String(FETCH_LEAD_FRAMES));
    await run(8_000);
    expect(variants()).toEqual(["s1a.k36"]);
    headphones();
    expect(root.dataset.linkKbps).toBe("700");
    expect(Number(root.dataset.fetchLead)).toBeGreaterThan(FETCH_LEAD_FRAMES);
  });
});

/* Review R3 (optional): the two defensive guards of the fallback path. */
describe("HeroPlayer fallback guards (review R3)", () => {
  it("an `error` on the detached base (no src, H.264 still loading) is not a second failure", async () => {
    HTMLMediaElement.prototype.canPlayType = () => "probably";
    net.fail = (c) =>
      c.id === "typing" && c.codec === "av1" ? 404 : undefined;
    net.hold = true;
    const view = render(<HeroPlayer />);
    const root = view.container.querySelector<HTMLElement>(".hero")!;
    const base = view.container.querySelector<HTMLVideoElement>(
      'video[data-clip="base"]',
    )!;
    await settle(3);
    expect(net.calls.map((c) => c.codec)).toEqual(["av1", "h264"]);
    expect(base).not.toHaveAttribute("src");
    act(() => {
      base.dispatchEvent(new Event("error"));
    });
    expect(root.dataset.state).not.toBe("failed");
    act(() => net.calls[1].resolve());
    await settle(3);
    expect(base).toHaveAttribute("src", expect.stringMatching(/^blob:/));
    expect(root.dataset.state).not.toBe("failed");
  });

  it("a late non-media play() rejection for the replaced AV1 source doesn't kill the H.264 loop", async () => {
    HTMLMediaElement.prototype.canPlayType = () => "probably";
    let rejectOld: ((e: unknown) => void) | undefined;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (rejectOld === undefined) {
        // First play() = the AV1 blob: the element errors at once, the
        // promise rejects later with a non-media error.
        this.dispatchEvent(new Event("error"));
        return new Promise((_, rej) => (rejectOld = rej));
      }
      return Promise.resolve();
    };
    const { root } = await mountHero(<HeroPlayer />);
    await settle(3);
    expect(root.dataset.state).toBe("live");
    rejectOld!(new DOMException("late", "NotAllowedError"));
    await settle(3);
    expect(root.dataset.state).toBe("live");
  });
});

describe("HeroPlayer reaction ledger per page load (hero polish, Ari t1040s5679)", () => {
  const reaction = (root: HTMLElement) => root.dataset.reaction;

  it("the 30 s same-reaction cooldown survives a remount", async () => {
    const first = await mountHero(<HeroPlayer />);
    glance(); // s1a.k36 at f36 (3 s)
    await run(3_500);
    expect(reaction(first.root)).toBe("glance-up:s1a.k36");
    first.unmount();
    const again = await mountHero(<HeroPlayer />);
    glance();
    expect(reaction(again.root)).toBe("glance-up:cooldown");
    expect(variants()).toEqual(["s1a.k36"]);
    // Page time keeps counting while nothing is mounted, too: 26.5 s after
    // the start it is still cooling down, 30.5 s after it is not.
    again.unmount();
    tick(26_000);
    const later = await mountHero(<HeroPlayer />);
    glance();
    expect(reaction(later.root)).toBe("glance-up:cooldown");
    later.unmount();
    tick(4_000);
    const last = await mountHero(<HeroPlayer />);
    glance();
    expect(reaction(last.root)).toMatch(/^glance-up:s1a\.k/);
  });

  it("the T6 cooldown (30 s) survives a remount", async () => {
    const first = await mountHero(<HeroPlayer />);
    headphones(); // t6.k36 at f36
    await run(3_500);
    expect(reaction(first.root)).toBe("speaker:t6.k36");
    first.unmount();
    const again = await mountHero(<HeroPlayer />);
    headphones();
    expect(reaction(again.root)).toBe("speaker:cooldown");
    expect(variants()).toEqual(["t6.k36"]);
  });

  it("the 6 s gap survives a remount: the next reaction waits for its join", async () => {
    const first = await mountHero(<HeroPlayer />);
    glance(); // s1a.k36 starts at 3 s
    await run(3_500);
    first.unmount();
    const again = await mountHero(<HeroPlayer />);
    // 0.5 s after the glance: a fresh queue would take the f36 join (3 s on
    // the new clock, 3.5 s after the glance); the gap needs >= 6 s, so f72.
    headphones();
    expect(reaction(again.root)).toBe("speaker:t6.k72");
  });

  it("an E2 poster visit before a remount completes with headphones after it (nod fetched)", async () => {
    const first = await mountHero(<HeroPlayer />);
    act(() => heroHotspot("queen-poster", "visit"));
    tick(2_000);
    first.unmount();
    await mountHero(<HeroPlayer />);
    headphones();
    expect(net.fetched()).toContain("nod.k180");
  });

  it("the egg's 10 s window still runs out while nothing is mounted", async () => {
    const first = await mountHero(<HeroPlayer />);
    act(() => heroHotspot("queen-poster", "visit"));
    first.unmount();
    tick(11_000);
    await mountHero(<HeroPlayer />);
    headphones();
    expect(net.fetched()).not.toContain("nod.k180");
  });

  it("a restored start is rounded UP to a frame of the new clock: the cooldown never ends earlier, and ends on a frame boundary (review N1)", async () => {
    // Mount A's clock starts at a0; the glance starts at its f36 = 3.0 s.
    const a0 = performance.now();
    const first = await mountHero(<HeroPlayer />);
    glance();
    await run(3_500);
    expect(reaction(first.root)).toBe("glance-up:s1a.k36");
    first.unmount();
    // 60 ms (0.72 frame) more: mount B's frame grid is off A's by 0.72
    // frame, so the start lands at -0.56 s on B's clock (-6.72 frames), in
    // the LOWER half of a frame: rounding up gives -6 frames, while
    // rounding to the nearest frame or down both give -7.
    tick(60);
    const b0 = performance.now();
    expect(b0 - a0).toBe(3_560);
    const again = await mountHero(<HeroPlayer />);
    // Exact end 29.44 s on B's clock; rounded up (start -0.5 s): 29.5 s;
    // rounded to nearest or down (start -7/12 s): 29.417 s.
    const at = (s: number) => tick(b0 + s * 1000 - performance.now());
    at(29.43); // after a nearest/rounded-down end, before the exact one
    glance();
    expect(reaction(again.root)).toBe("glance-up:cooldown");
    at(29.47); // after the exact end, before the frame it was rounded up to
    glance();
    expect(reaction(again.root)).toBe("glance-up:cooldown");
    at(29.52); // past the rounded-up end
    glance();
    expect(reaction(again.root)).toMatch(/^glance-up:s1a\.k/);
  });

  it("a new page load (new visit) starts with a fresh ledger", async () => {
    const first = await mountHero(<HeroPlayer />);
    glance();
    await run(3_500);
    first.unmount();
    resetHeroVisitForTests();
    const again = await mountHero(<HeroPlayer />);
    glance();
    expect(reaction(again.root)).toMatch(/^glance-up:s1a\.k/);
  });
});

describe("HeroPlayer leaving home (hero polish, Ari t1040s5679)", () => {
  const s1aCut = (bytes: number) => (c: { id: string }) =>
    c.id === "s1a.k36" ? { bytes, end: "stall" as const } : undefined;

  it("aborts a reaction download in flight, charged only the bytes that arrived; back home it is fetched again (an abort is not a failure)", async () => {
    const first = await mountHero(<HeroPlayer />);
    net.hold = true;
    await run(1_700); // the f36 join is due
    glance();
    expect(variants()).toEqual(["s1a.k36"]);
    net.partial = s1aCut(30_000);
    net.calls.filter((c) => c.id === "s1a.k36").forEach((c) => c.resolve());
    await settle(2);
    first.unmount();
    heroLeft(); // HeroMount's unmount (a hotspot page)
    await settle(2);
    expect(net.calls.find((c) => c.id === "s1a.k36")!.aborted).toBe(true);
    net.hold = false;
    net.partial = undefined;
    tick(31_000); // past the glance's 30 s cooldown (it may have started)
    const back = await mountHero(<HeroPlayer />);
    expect(bytes(back.root)).toBe(H264.typing + 30_000);
    expect(net.sent()).toBe(bytes(back.root));
    tick(1_700);
    glance();
    await run(3_500);
    expect(variants()).toEqual(["s1a.k36", "s1a.k36"]);
    expect(bytes(back.root)).toBe(H264.typing + 30_000 + H264.s1aK36);
    expect(net.sent()).toBe(bytes(back.root));
    expect(net.sent()).toBeLessThanOrEqual(CAP);
  });

  it("leaving home with one clip finished and one in flight: only the in-flight one is refunded; the finished one stays charged and the cap holds later (review N2)", async () => {
    const view = await mountHero(<HeroPlayer />);
    glance(); // s1a.k36, downloaded in full
    await run(3_500);
    expect(net.fetched()).toEqual(["typing", "s1a.k36"]);
    // The egg nod (poster visit, then headphones intent) starts downloading
    // and stalls after 20,000 B.
    net.hold = true;
    net.partial = (c) =>
      c.id === "nod.k180" ? { bytes: 20_000, end: "stall" } : undefined;
    act(() => heroHotspot("queen-poster", "visit"));
    act(() => heroHotspot("headphones", "intent"));
    expect(net.fetched()).toEqual(["typing", "s1a.k36", "nod.k180"]);
    net.calls.find((c) => c.id === "nod.k180")!.resolve();
    await settle(2);
    view.unmount();
    heroLeft();
    await settle(2);
    expect(net.calls.find((c) => c.id === "s1a.k36")!.aborted).toBe(false);
    expect(net.calls.find((c) => c.id === "nod.k180")!.aborted).toBe(true);
    net.hold = false;
    net.partial = undefined;
    const back = await mountHero(<HeroPlayer />);
    expect(bytes(back.root)).toBe(H264.typing + H264.s1aK36 + 20_000);
    expect(net.sent()).toBe(bytes(back.root));
    // The finished clip is still attached (not refetched) ...
    await settle(2);
    expect(clipEl(back.container, "s1a.k36").preload).toBe("auto");
    // ... and every later glance (past each cooldown, at varied joins) plus
    // the egg nod stays inside the cap, counted exactly.
    for (let i = 0; i < 6; i++) {
      tick(31_000 + i * 3_000);
      glance();
      await run(4_000);
    }
    act(() => heroHotspot("queen-poster", "visit"));
    act(() => heroHotspot("headphones", "intent"));
    await settle(3);
    expect(new Set(variants()).size).toBe(variants().length);
    expect(variants().length).toBeLessThanOrEqual(5);
    expect(net.sent()).toBe(bytes(back.root));
    expect(net.sent()).toBeLessThanOrEqual(CAP);
  });

  it("lets the typing loop download finish (needed back home; a second download would be charged again)", async () => {
    net.hold = true;
    const view = render(<HeroPlayer />);
    await settle(2);
    expect(net.fetched()).toEqual(["typing"]);
    view.unmount();
    heroLeft();
    expect(net.calls[0].aborted).toBe(false);
    net.calls[0].resolve();
    net.hold = false;
    const back = await mountHero(<HeroPlayer />);
    expect(net.fetched()).toEqual(["typing"]);
    expect(bytes(back.root)).toBe(H264.typing);
  });

  it("a fetch joined at a remount that is then aborted stays askable: not refused like a failure (kills the abort-as-failure mutation)", async () => {
    const first = await mountHero(<HeroPlayer />);
    net.hold = true;
    await run(1_700);
    glance();
    expect(variants()).toEqual(["s1a.k36"]);
    first.unmount(); // a resize: the fetch stays in flight
    const again = await mountHero(<HeroPlayer />); // joins it
    // An abort reaching the joined fetch while this mount is live (the
    // leave handler is the abort path that reaches joined fetches).
    heroLeft();
    await settle(3);
    expect(net.calls.find((c) => c.id === "s1a.k36")!.aborted).toBe(true);
    expect(bytes(again.root)).toBe(H264.typing);
    net.hold = false;
    // Past the 30 s cooldown (in case the glance started) and back at the
    // same point of the 18 s loop (37.7 s = 2 loops + 1.7 s): the same f36
    // join, so the very clip whose joined fetch was aborted is asked for.
    tick(37_700);
    glance();
    await run(3_500);
    expect(variants()).toEqual(["s1a.k36", "s1a.k36"]);
    expect(clipEl(again.container, "s1a.k36")).toHaveAttribute(
      "src",
      expect.stringMatching(/^blob:/),
    );
  });
});
