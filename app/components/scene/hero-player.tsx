import type { CSSProperties } from "react";
import { useEffect, useRef } from "react";

import { BASE_LOOP, type ClipSource } from "~/scene/hero/base-loop";
import { pickSource } from "~/scene/hero/clip-store";
import {
  absFrameAt,
  createClock,
  driftFrames,
  frameTime,
  mod,
} from "~/scene/hero/clock";
import type { ReactionEngine, ReactionHost } from "~/scene/hero/hero-reactions";
import { HERO_RECT, heroLayerStyle, heroRectKey } from "~/scene/hero/media";
import { DUSK_MEDIA, type PhaseMedia } from "~/scene/hero/phase-media";
import { heroVisitMedia } from "~/scene/hero/visit-media";

const FPS = BASE_LOOP.fps;
/** Re-seek the loop only when it is this many frames off the clock. */
const MAX_DRIFT_FRAMES = 1.5;

type FrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: () => void) => number;
};

/** Calls cb once the element has a decoded frame on screen. */
function onFirstFrame(v: FrameCallbackVideo, cb: () => void) {
  if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(cb);
  else if (v.readyState >= 2) cb();
  else v.addEventListener("loadeddata", cb, { once: true });
}

/**
 * Loads the reactions chunk (code split, change 1). A module-level hook so
 * tests can wait for it; the import() itself is what Vite splits on.
 */
export const loadReactions = () => import("~/scene/hero/hero-reactions");

/**
 * Plays the hero character's typing loop over the still, on the shared
 * clock. Lazy chunk (see HeroMount), the only player code on the critical
 * path. Once the loop shows its first frame it lazy-loads the reactions
 * chunk (scene/hero/hero-reactions.ts: the clip registry, the reaction
 * queue, the E2 egg, the hover/focus wiring), which appends the action
 * <video>s and drives them from this component's clock.
 *
 * Every clip, the loop included, is fetched once into a Blob and played
 * from its object URL (clip-store.ts), so the per-visit byte budget counts
 * clips, not requests, and holds with the HTTP cache off (change 2).
 */
export default function HeroPlayer({
  media = DUSK_MEDIA,
  frozen = false,
  rotationPrefetch = false,
  rotationNod = false,
  s5Phone = false,
}: {
  /**
   * The clip pack to play: the hero's time-of-day phase (phase-media.ts).
   * Default dusk, the locked set. HeroMount keys the player by phase, so a
   * different pack is a remount, never a swap in place.
   */
  media?: PhaseMedia;
  frozen?: boolean;
  /**
   * FEATURE_HERO_ROTATION_PREFETCH: let the draft auto-rotation fetch its
   * next clip 6 s ahead (the server flag is on by default since 6 Dec 2026;
   * this prop defaults to false). Off: media is fetched only on intent or a
   * trigger, and a rotation occurrence whose clip isn't buffered is skipped.
   */
  rotationPrefetch?: boolean;
  /** FEATURE_HERO_ROTATION_NOD: keep the nod's auto-rotation slot (off: PLAN §3). */
  rotationNod?: boolean;
  /** FEATURE_HERO_S5_PHONE: the phone hotspot plays S5 (locked; the server flag is on by default since 20 Dec 2026; this prop defaults to false). */
  s5Phone?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLVideoElement>(null);
  const flags = useRef({ rotationPrefetch, rotationNod, s5Phone });
  flags.current = { rotationPrefetch, rotationNod, s5Phone };
  const frozenRef = useRef(frozen);
  /** Set by the main effect: applies a freeze change to the running player. */
  const applyFreeze = useRef<((frozen: boolean) => void) | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    const base = baseRef.current as FrameCallbackVideo | null;
    if (!root || !base) return;
    const clock = createClock();
    let raf = 0;
    let dead = false;
    let unmounted = false;
    let live = false;
    let engine: ReactionEngine | null = null;

    // Per-visit byte budget (M3), per clip (change 2). The codec is the
    // first source the browser can play (the <source> selection rule), so
    // it is known before anything is fetched. Budget, clip store and the
    // chosen source belong to the page load, not to this mount
    // (visit-media.ts): a remount after a resize or a hotspot round trip
    // re-uses the loop's blob and keeps charging the same budget.
    const loop = media.base;
    const visit = heroVisitMedia(media.id);
    const { budget, store } = visit;
    const sources = loop.clip.sources;
    let source: ClipSource =
      visit.source ??
      pickSource(sources, (t) => base.canPlayType(t)) ??
      sources[sources.length - 1];
    visit.source = source;
    budget.setCodec(source.codec);
    budget.charge(loop.clip); // once per visit (a Set): 0 on a remount
    if (budget.wasted) root.dataset.wasted = String(budget.wasted);
    const syncBytes = () => {
      root.dataset.bytes = String(budget.spent);
      root.dataset.fetches = String(store.fetches);
    };

    const fail = () => {
      dead = true;
      root.dataset.state = "failed"; // the still underneath stays
    };
    // A play() interrupted by pause() (freeze, tab hidden) rejects with
    // AbortError; that is not a media failure. A play() of a source that
    // won't decode rejects with NotSupportedError (as the element's `error`
    // fires): while a later source is left, that is the codec fallback's
    // job, not a failure (review B1). A rejection for a source that has
    // already been replaced is stale and ignored.
    const playFailed = (from: ClipSource) => (e: unknown) => {
      if (frozenRef.current || (e as Error | undefined)?.name === "AbortError")
        return;
      if (from !== source) return; // the fallback already moved on
      if ((e as Error | undefined)?.name === "NotSupportedError" || base.error)
        return fallbackFrom(from);
      fail();
    };
    const host: ReactionHost = {
      root,
      clock,
      budget,
      store,
      fps: FPS,
      frozen: () => frozenRef.current,
      dead: () => dead,
      link: () => store.link(source.src),
      rotationNod: () => flags.current.rotationNod,
      rotationPrefetch: () => flags.current.rotationPrefetch,
      s5Phone: () => flags.current.s5Phone,
      visit,
      media,
    };
    // First frame up: show the loop, then lazy-load the reactions chunk.
    const goLive = () =>
      onFirstFrame(base, () => {
        if (dead || unmounted || live) return;
        live = true;
        root.dataset.state = "live";
        loadReactions().then(
          (m) => {
            if (unmounted || dead || engine) return;
            engine = m.startReactions(host);
            if (frozenRef.current) engine.freeze(true);
          },
          () => {
            // No reactions chunk (offline, a deploy in between): the loop
            // carries on without reactions.
          },
        );
      });
    const play = () => {
      // Bind the source BEFORE play(): a synchronous `error` inside play()
      // may already move `source` on to the fallback.
      const onFail = playFailed(source);
      base.play().then(goLive, onFail);
    };
    const attach = (url: string) => {
      if (unmounted) return;
      base.src = url;
      base.currentTime = frameTime(
        mod(absFrameAt(clock.now(), FPS), loop.frames),
        FPS,
      );
      if (!frozenRef.current && !document.hidden) play();
    };
    const fetchBase = () => {
      const from = source;
      store.load(from.src, from.type).then(attach, (e: unknown) => {
        // A load failure (404, network error) is handled like a decode
        // failure: fall back to the next source while one is left, fail on
        // the last one (review R1; base 7c6ea46 did this natively).
        if (!unmounted && (e as Error | undefined)?.name !== "AbortError")
          fallbackFrom(from);
      });
      syncBytes(); // after load(): data-fetches counts this request
    };
    // A source that won't decode is not fatal while another is left: what
    // it downloaded stays charged (budget.waste), its blob is freed (review
    // N6), and the next source is fetched (AV1 -> H.264). Only the last
    // source failing means no clip can play. Both the element's `error`
    // event and play()'s NotSupportedError land here; whichever comes
    // second finds `source` already moved on and does nothing.
    const fallbackFrom = (from: ClipSource) => {
      if (dead || unmounted || from !== source) return;
      const i = sources.indexOf(from);
      if (i < 0 || i >= sources.length - 1) return fail();
      budget.waste(store.received(from.src));
      source = sources[i + 1];
      visit.source = source;
      budget.setCodec(source.codec);
      root.dataset.wasted = String(budget.wasted);
      base.pause();
      base.removeAttribute("src");
      base.load();
      store.release(from.src);
      fetchBase();
    };
    // Only an error of the source actually attached counts (removing the
    // src above, or a stale blob, must not trigger a second fallback).
    const onError = () => {
      if (!base.getAttribute("src")) return;
      fallbackFrom(source);
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (dead || clock.paused || frozenRef.current) return;
      const t = clock.now();
      // Base loop: free-runs, re-seeked only on real drift.
      if (base.readyState >= 1) {
        const baseFrame = mod(absFrameAt(t, FPS), loop.frames);
        const d = driftFrames(base.currentTime, baseFrame, FPS, loop.frames);
        if (Math.abs(d) > MAX_DRIFT_FRAMES)
          base.currentTime = frameTime(baseFrame, FPS);
      }
      engine?.tick(t);
    };

    // Freeze (WCAG 2.2.2) is an instant stop: the clock and every <video>
    // pause where they are, so the visible frame (base or action) holds.
    // Playing again resumes the same clock, so the splice stays in sync.
    applyFreeze.current = (on: boolean) => {
      engine?.freeze(on);
      if (dead) return;
      if (on) {
        clock.pause();
        base.pause();
      } else if (!document.hidden) {
        clock.resume();
        if (base.src) play();
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        engine?.hidden();
        clock.pause();
        base.pause();
      } else if (!frozenRef.current) {
        clock.resume();
        if (base.src) play();
      }
    };

    base.addEventListener("error", onError);
    document.addEventListener("visibilitychange", onVisibility);
    // A loop download that failed while no player was mounted takes the
    // fallback path now (its bytes stay charged); otherwise load() returns
    // the blob already fetched this visit, or joins the fetch in flight.
    if (store.state(source.src) === "failed") fallbackFrom(source);
    else fetchBase();
    raf = requestAnimationFrame(tick);
    if (frozenRef.current) applyFreeze.current(true);
    return () => {
      unmounted = true;
      applyFreeze.current = null;
      engine?.dispose();
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
      base.removeEventListener("error", onError);
      base.pause();
      base.removeAttribute("src");
      // No store.dispose(): the visit keeps its blobs and lets fetches in
      // flight finish (already charged), for the next mount (visit-media.ts).
    };
  }, [media]);

  useEffect(() => {
    if (frozenRef.current === frozen) return;
    frozenRef.current = frozen;
    applyFreeze.current?.(frozen);
  }, [frozen]);

  return (
    <div
      ref={rootRef}
      className="hero"
      data-state="loading"
      data-phase={media.id}
      data-shown="base"
      data-frozen={frozen ? "" : undefined}
      aria-hidden="true"
    >
      {/* One layer per crop (hero_layer): the box and the feather mask of the
          crop. This is the default layer, HERO_RECT's: the loop and every
          installed clip. A clip baked at a wider crop gets its own layer from
          the reactions chunk (hero-reactions.ts), over this one. */}
      <div
        className="hero_layer"
        data-rect={heroRectKey(HERO_RECT)}
        style={heroLayerStyle(HERO_RECT) as CSSProperties}
      >
        {/* The loop: muted, inline, looping, no controls. No <source>s: the
            player picks the codec and attaches the fetched blob. */}
        <video
          ref={baseRef}
          className="hero_clip"
          data-clip="base"
          muted
          playsInline
          loop
          preload="auto"
          disablePictureInPicture
          disableRemotePlayback
          aria-hidden="true"
          tabIndex={-1}
        />
      </div>
    </div>
  );
}
