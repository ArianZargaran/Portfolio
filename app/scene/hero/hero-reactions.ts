/**
 * Lazy reactions chunk (change 1, code split). The loop player
 * (components/scene/hero-player.tsx) imports this with a dynamic import()
 * once the typing loop shows its first frame, so the clip registry, the
 * reaction queue, the E2 egg, the event wiring and the warm pool never sit
 * on the first-paint path, and never load at all for reduced motion,
 * Save-Data, the tablet/mobile compositions or a stored freeze (the loop
 * player itself doesn't load there).
 *
 * The logic is the one that lived in hero-player.tsx through 7c6ea46,
 * unchanged except where changes 2 and 3 deliberately update it:
 * - every clip is fetched once into a Blob through the shared ClipStore and
 *   played from its object URL (per-clip byte count, cache on or off);
 * - a queued reaction's clip is fetched only FETCH_LEAD_FRAMES before it
 *   cuts in, and a fetch the queue no longer needs (a replaced glance in
 *   poster-then-headphones) is aborted and refunded down to the bytes that
 *   actually arrived.
 */
import {
  actionsFor,
  ACTIONS,
  rectOf,
  type ActionDef,
  type ActionId,
  type Clip,
} from "./actions";
import type { Budget } from "./budget";
import type { ClipStore, LinkEstimate } from "./clip-store";
import { FRAME_EPS, frameTime, driftFrames, type SceneClock } from "./clock";
import {
  applyEgg,
  armEgg,
  disarmEgg,
  EGG,
  eggBusyUntil,
  eggVisit,
  eggWouldComplete,
  initialEgg,
  stepEgg,
} from "./egg";
import { onHeroLeave } from "./leave";
import { heroLayerStyle, heroRectKey, type HeroRect } from "./media";
import type { PhaseMedia } from "./phase-media";
import { onHeroHotspot, onHeroReaction } from "./reaction-bus";
import {
  abandonedFetches,
  fetchDue,
  fetchLeadFrames,
  gateRotation,
  initialQueue,
  initialRotationGate,
  planReaction,
  request,
  resolveState,
  rotationBusyUntil,
  setFrozen,
  step,
} from "./reactions";
import {
  clipEndAbs,
  decide,
  heroRotation,
  nextOccurrence,
  stateAt,
  type Occurrence,
  type Shown,
} from "./schedule";
import { HOTSPOT_REACTIONS, wireTriggers } from "./triggers";
import type { VisitMedia } from "./visit-media";
import { isPrimed, warmTargets } from "./warm";

/** Re-seek a clip only when it is this many frames off the clock. */
const MAX_DRIFT_FRAMES = 1.5;
/** Start buffering a rotation clip this long before it can cut in. */
const PRELOAD_S = 6;

type FrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: () => void) => number;
};

/** Calls cb once the element has a decoded frame on screen. */
export function onFirstFrame(v: FrameCallbackVideo, cb: () => void) {
  if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(cb);
  else if (v.readyState >= 2) cb();
  else v.addEventListener("loadeddata", cb, { once: true });
}

/** What the loop player shares with the reactions chunk. */
export interface ReactionHost {
  /** The `.hero` root: action <video>s are appended to it. */
  root: HTMLElement;
  clock: SceneClock;
  budget: Budget;
  store: ClipStore;
  fps: number;
  frozen(): boolean;
  dead(): boolean;
  rotationNod(): boolean;
  rotationPrefetch(): boolean;
  /**
   * FEATURE_HERO_S5_PHONE (the server flag is on by default since the S5
   * Option C lock; off = kill switch): the phone hotspot sends the S5 phone
   * check. Absent means off (the prop defaults to false, like the other flags).
   */
  s5Phone?(): boolean;
  /** The base loop's download speed (adaptive fetch lead, review N1). */
  link(): LinkEstimate | undefined;
  /** This page load's media (visit-media.ts): keeps the reaction ledger across mounts. */
  visit?: Pick<VisitMedia, "ledger">;
  /** The clip pack the hero plays (phase-media.ts). Absent = dusk, the registry's own clips. */
  media?: PhaseMedia;
}

/** Page time in seconds (keeps running while no player is mounted). */
const pageNow = () => performance.now() / 1000;

export interface ReactionEngine {
  /** Runs once per animation frame while the player is live and not frozen. */
  tick(t: number): void;
  /** Freeze (WCAG 2.2.2) on/off: instant stop / resume of the action clip. */
  freeze(on: boolean): void;
  /** Tab hidden: back to the base, egg disarmed. */
  hidden(): void;
  dispose(): void;
}

/** The action clip <video>: muted, inline, no controls, nothing fetched until a blob is attached. */
function actionVideo(a: ActionDef): HTMLVideoElement {
  const v = document.createElement("video");
  v.className = "hero_clip";
  v.dataset.clip = a.id;
  v.muted = true;
  v.setAttribute("muted", "");
  v.playsInline = true;
  v.setAttribute("playsinline", "");
  v.preload = "none";
  v.setAttribute("disablepictureinpicture", "");
  v.setAttribute("disableremoteplayback", "");
  v.setAttribute("aria-hidden", "true");
  v.tabIndex = -1;
  return v;
}

/**
 * The layer a clip baked at `rect` plays in: one per distinct crop, created
 * on first use. The default crop's layer is the player's own (it holds the
 * loop); a wider crop gets a new layer appended after it, so it paints over
 * the loop, with its own box and feather mask (heroLayerStyle).
 */
export function heroLayer(root: HTMLElement, rect: HeroRect): HTMLElement {
  const key = heroRectKey(rect);
  const have = (Array.from(root.children) as HTMLElement[]).find(
    (l) => l.classList.contains("hero_layer") && l.dataset.rect === key,
  );
  if (have) return have;
  const layer = document.createElement("div");
  layer.className = "hero_layer";
  layer.dataset.rect = key;
  for (const [name, value] of Object.entries(heroLayerStyle(rect)))
    layer.style.setProperty(name, value);
  root.appendChild(layer);
  return layer;
}

export function startReactions(host: ReactionHost): ReactionEngine {
  const { root, clock, budget, store, fps: FPS } = host;
  // The registry of the hero's phase: same ids, windows and crops for every
  // phase, the phase's own files and byte sizes (actionsFor). Scheduling
  // still reasons over ACTIONS' metadata; every fetch, charge and source
  // lookup goes through clipOf so it always sees this phase's clip.
  const actions = host.media ? actionsFor(host.media) : ACTIONS;
  const clipOf = (a: ActionDef): Clip => actions[a.id].clip;
  const els: Partial<Record<ActionId, FrameCallbackVideo>> = {};
  for (const a of Object.values(actions)) {
    els[a.id] = actionVideo(a);
    heroLayer(root, rectOf(a)).appendChild(els[a.id]!);
  }
  let disposed = false;
  let shown: Shown = "base";
  let prepared: ActionId | null = null;
  let ready = false;
  // Generation of the current prepare: bumped by every prepare and every
  // release, so a play()/first-frame callback left over from an earlier
  // prepare (even of the same clip) can never mark a newer one ready.
  let prepareGen = 0;
  const currentPrepare = (gen: number, id: ActionId) => () =>
    gen === prepareGen && prepared === id;
  let queue = initialQueue(host.frozen());
  let rotGate = initialRotationGate();
  // E2 egg (M4), outside the queue. Hotspot visits come from the event
  // wiring (M5); a completed sequence arms the nod on the next frame,
  // once the queue has scheduled T6 (so the nod waits for its end).
  let egg = initialEgg();

  // Hero polish (Ari t1040s5679): the cooldown ledger and the egg's poster
  // visit belong to the page load, not to this mount. Restore what the
  // visit's last engine saved onto this mount's clock: an age measured on
  // the old clock (paused time excluded, as before) plus the page time
  // since then (time with no player mounted counts). A start is rounded UP
  // to the start of a frame of this clock (frame-quantized, live-review
  // S1), so a cooldown can only end up to one frame later, never earlier.
  const saved = host.visit?.ledger;
  if (saved) {
    const now = clock.now();
    const gone = Math.max(0, pageNow() - saved.at);
    const at = (age: number) =>
      Math.ceil((now - age - gone) * FPS - FRAME_EPS) / FPS;
    const lastStart: Partial<Record<string, number>> = {};
    for (const [k, age] of Object.entries(saved.lastStart))
      if (age !== undefined) lastStart[k] = at(age);
    queue = {
      ...queue,
      lastStart,
      starts: saved.starts.filter((a) => a + gone < 60).map(at),
    };
    if (saved.eggFirst !== undefined)
      egg = { first: now - saved.eggFirst - gone };
  }
  const saveLedger = () => {
    if (!host.visit) return;
    const now = clock.now();
    const lastStart: Partial<Record<string, number>> = {};
    for (const [k, t] of Object.entries(queue.lastStart))
      if (t !== undefined) lastStart[k] = now - t;
    host.visit.ledger = {
      at: pageNow(),
      lastStart,
      starts: queue.starts.map((t) => now - t),
      eggFirst: egg.first === undefined ? undefined : now - egg.first,
    };
  };

  const srcOf = (clip: Clip) =>
    clip.sources.find((s) => s.codec === budget.codec) ?? clip.sources[0];
  /** Fetch started or done for this clip (in the visit's codec). */
  const loading = (a: ActionDef) => {
    const st = store.state(srcOf(clipOf(a)).src);
    return st === "fetching" || st === "done";
  };
  /** The clip's blob is attached: it can play without touching the network. */
  const isFetched = (id: ActionId) => els[id]?.preload === "auto";
  const syncData = () => {
    root.dataset.bytes = String(budget.spent);
    root.dataset.wasted = String(budget.wasted);
    root.dataset.fetches = String(store.fetches);
  };
  // Reaction clips whose fetch the queue started (change 3).
  const queueFetches = new Set<ActionId>();
  // Review N1: fetch lead from the measured link, per clip size. The most
  // pessimistic of: the base loop's download, the latest reaction clip's
  // download, and the browser's own estimate (Network Information API
  // downlink/rtt, where it exists).
  let clipLink: LinkEstimate | undefined;
  const linkNow = (): LinkEstimate | undefined => {
    const c = (
      navigator as { connection?: { downlink?: number; rtt?: number } }
    ).connection;
    const all = [
      host.link(),
      clipLink,
      c && c.downlink && c.downlink > 0
        ? { bps: c.downlink * 1e6, ttfbMs: c.rtt ?? 0 }
        : undefined,
    ].filter((x): x is LinkEstimate => !!x);
    if (!all.length) return undefined;
    const l = {
      bps: Math.min(...all.map((x) => x.bps)),
      ttfbMs: Math.max(...all.map((x) => x.ttfbMs)),
    };
    root.dataset.linkKbps = String(Math.round(l.bps / 1000));
    return l;
  };
  const due = (occ: Occurrence, abs: number) => {
    const lead = fetchLeadFrames(
      srcOf(clipOf(occ.action)).bytes,
      linkNow(),
      FPS,
    );
    root.dataset.fetchLead = String(lead);
    return fetchDue(occ, abs, lead);
  };
  let aborted = 0;
  // Clips whose fetch failed (404, network error) this visit: never asked
  // for again, so a broken clip can't be re-fetched on every tick (review
  // R1). Its request is refused like an unaffordable one; the loop plays.
  const failedClips = new Set<string>();

  // Clips this visit already fetched (or is fetching) under an earlier
  // mount (visit-media.ts): attach their blobs to this mount's elements
  // instead of fetching or charging them again; a clip that failed earlier
  // in the visit stays refused (review R1).
  for (const a of Object.values(actions)) {
    const s = srcOf(clipOf(a));
    const st = store.state(s.src);
    if (st === "failed") failedClips.add(s.src);
    else if (st === "fetching" || st === "done")
      store.load(s.src, s.type).then(
        (url) => {
          if (disposed || !els[a.id]) return;
          els[a.id]!.src = url;
          els[a.id]!.preload = "auto";
        },
        () => {
          // A fetch joined in flight that fails after this mount started
          // (review2 S1): refuse the clip from now on, like one that failed
          // earlier, and show the refund. The mount that started the fetch
          // registered its handler first (same promise), so its refund to
          // what arrived has already run when this one syncs data-bytes.
          // An abort is not a failure: the clip may be asked for again
          // (whoever aborted it refunded it first; show that too).
          if (store.state(s.src) === "failed") failedClips.add(s.src);
          if (!disposed) syncData();
        },
      );
  }

  /** Charges and starts the single fetch of an action clip. */
  const fetchClip = (a: ActionDef): boolean => {
    const v = els[a.id];
    if (!v) return false;
    if (loading(a)) return true;
    if (failedClips.has(srcOf(clipOf(a)).src)) return false;
    if (!budget.charge(clipOf(a))) {
      root.dataset.budget = "full";
      return false;
    }
    const s = srcOf(clipOf(a));
    store.load(s.src, s.type).then(
      (url) => {
        if (disposed) return;
        v.src = url;
        v.preload = "auto";
        queueFetches.delete(a.id);
        clipLink = store.link(s.src) ?? clipLink;
      },
      () => {
        // A failed fetch keeps only what arrived; an aborted one was
        // refunded where it was aborted.
        if (store.state(s.src) === "failed") {
          failedClips.add(s.src);
          budget.refund(clipOf(a), store.received(s.src));
          queueFetches.delete(a.id);
          if (!disposed) syncData();
        }
      },
    );
    syncData();
    return true;
  };
  /**
   * A reaction clip (S1a, T6) is affordable only while the E2 egg nod still
   * fits beside it, so hovers can never starve the egg (review N1).
   */
  const affordable = (a: ActionDef): boolean =>
    loading(a) || budget.canFetchKeeping(clipOf(a), [clipOf(EGG.action)]);
  const fetchReactionClip = (a: ActionDef): boolean => {
    if (loading(a)) return true;
    if (!affordable(a)) {
      root.dataset.budget = "full";
      return false;
    }
    if (!fetchClip(a)) return false;
    queueFetches.add(a.id);
    return true;
  };
  /** Change 3: abort fetches the queue no longer needs; refund what didn't arrive. */
  const abortAbandoned = () => {
    for (const id of abandonedFetches(queue, queueFetches)) {
      queueFetches.delete(id);
      const a = actions[id];
      const src = srcOf(clipOf(a)).src;
      if (store.state(src) !== "fetching") continue;
      budget.refund(clipOf(a), store.abort(src));
      aborted++;
      root.dataset.aborted = String(aborted);
      syncData();
    }
  };

  // Hero polish (Ari t1040s5679): leaving home aborts every reaction, egg
  // or rotation clip of this visit still downloading (this engine's or one
  // an earlier mount started), refunded down to the bytes that arrived, as
  // for an abandoned fetch. An abort is not a failure: the clip may be
  // fetched again back home. The typing loop is left to finish: it is
  // needed the moment the visitor is back, and a second download of it
  // would be charged again. Registered per engine, but it only uses the
  // visit's budget and store, so it still works after dispose().
  onHeroLeave(() => {
    for (const a of Object.values(actions)) {
      const src = srcOf(clipOf(a)).src;
      if (store.state(src) === "fetching")
        budget.refund(clipOf(a), store.abort(src));
    }
  });

  // Frame up to which a live rotation clip or committed egg nod holds the
  // stage (from the last tick), for planning a reaction's join.
  let busyUntil = 0;
  let eggPending = false;
  const hotspotIntent = (id: string) => {
    if (eggWouldComplete(egg, id, clock.now())) fetchClip(EGG.action);
  };
  const hotspotVisit = (id: string) => {
    if (host.dead() || host.frozen()) return;
    const r = eggVisit(egg, id, clock.now());
    egg = r.state;
    if (r.completed && fetchClip(EGG.action)) eggPending = true;
  };
  const leaveHero = () => {
    egg = disarmEgg(egg);
    eggPending = false;
  };
  const offHotspot = onHeroHotspot((id, kind) => {
    if (kind === "intent") hotspotIntent(id);
    else if (kind === "visit") hotspotVisit(id);
    else leaveHero();
  });

  // Intent (hover/focus, dwell-confirmed) and the request first dry-run
  // the queue (planReaction: freeze, cooldowns, playing/locked slot, the
  // join step would pick, own entry). A refused plan or an unaffordable
  // clip fetches nothing and the request is dropped: the loop carries on.
  // An accepted one fetches its single variant only when it is due
  // (fetchDue, change 3); until then a newer request may replace it for free.
  const offReaction = onHeroReaction((id, kind) => {
    if (host.dead() || host.frozen() || document.hidden) return;
    // S5 kill switch: the phone reaction is refused (nothing fetched) when
    // FEATURE_HERO_S5_PHONE is off, whoever sent it.
    if (id === "phone" && !host.s5Phone?.()) return;
    const t = clock.now();
    const abs = stateAt(t).abs;
    const plan = planReaction(queue, id, t, abs, busyUntil);
    root.dataset.reaction = plan.ok
      ? `${id}:${plan.action.id}`
      : `${id}:${plan.reason}`;
    if (!plan.ok) return;
    if (!affordable(plan.action)) {
      root.dataset.budget = "full";
      root.dataset.reaction = `${id}:budget`;
      return;
    }
    if (kind !== "request") return;
    // Schedule straight away onto the planned join (review R1): left
    // unscheduled until the next tick, a request in the last tick of
    // frame J-4 would be re-planned at J-3 onto J+36 and fetch a second
    // variant while the first is never played.
    queue = step(request(queue, id, t).state, t, abs, busyUntil);
    abortAbandoned();
    const occ = queue.slot?.occ;
    if (occ && due(occ, abs) && !fetchReactionClip(occ.action)) {
      root.dataset.reaction = `${id}:budget`;
      queue = { ...queue, slot: undefined };
    }
  });

  // The base loop is always visible; an action clip covers it while on.
  const setShown = (next: Shown) => {
    if (next === shown) return;
    if (next !== "base") els[next]?.setAttribute("data-on", "");
    if (shown !== "base") els[shown]?.removeAttribute("data-on");
    shown = next;
    root.dataset.shown = next;
  };
  // Warm pool (M6): action elements seeked to their first clip frame and
  // held paused just before they cut in (at most 2, plus the base).
  const warmed = new Set<ActionId>();
  const warm = (targets: ReturnType<typeof warmTargets>) => {
    const want = new Set(targets.map((w) => w.action.id));
    warmed.forEach((id) => !want.has(id) && warmed.delete(id));
    for (const { action } of targets) {
      const v = els[action.id];
      if (!v || warmed.has(action.id) || prepared === action.id) continue;
      if (v.preload !== "auto" || v.readyState < 1) continue; // not fetched yet
      v.pause();
      v.currentTime = frameTime(0, FPS);
      warmed.add(action.id);
    }
  };
  const release = () => {
    if (!prepared) return;
    els[prepared]?.pause();
    prepared = null;
    ready = false;
    prepareGen++;
  };

  const tick = (t: number) => {
    if (disposed || host.dead()) return;
    const rotation0 = heroRotation(host.rotationNod());
    const gated = gateRotation(
      queue,
      rotGate,
      stateAt(t, rotation0),
      t,
      isFetched,
    );
    queue = gated.queue;
    rotGate = gated.gate;
    const rotation = gated.rotation;
    const abs = rotation.abs;
    busyUntil = Math.max(rotationBusyUntil(rotation), eggBusyUntil(egg, abs));
    queue = step(queue, t, abs, busyUntil);
    if (eggPending) {
      eggPending = false;
      const t6 =
        queue.playing?.id === EGG.reaction
          ? queue.playing.occ
          : queue.slot?.id === EGG.reaction
            ? queue.slot.occ
            : undefined;
      egg = armEgg(egg, abs, t6 ? clipEndAbs(t6) : 0);
    }
    egg = stepEgg(egg, abs, [
      queue.slot?.occ,
      queue.playing?.occ,
      rotation.action?.occurrence,
    ]);
    const s = resolveState(applyEgg(rotation, egg), queue);

    // A queued reaction (possibly rescheduled onto another variant) is
    // fetched once it is due; one that can no longer be afforded is dropped.
    abortAbandoned();
    const queued = queue.slot?.occ;
    if (queued && !loading(queued.action)) {
      if (!affordable(queued.action)) queue = { ...queue, slot: undefined };
      else if (due(queued, abs) && !fetchReactionClip(queued.action))
        queue = { ...queue, slot: undefined };
    }
    // The auto-rotation (a DRAFT for Ari, not a reaction) buffers its next
    // clip ahead of the cut-in only behind FEATURE_HERO_ROTATION_PREFETCH.
    const next = nextOccurrence(s.abs, rotation0);
    if (
      host.rotationPrefetch() &&
      next &&
      next.start + next.action.clip.firstFrame - s.abs < PRELOAD_S * FPS
    )
      fetchClip(next.action);

    warm(
      warmTargets(s.abs, [queue.slot?.occ, egg.armed?.occ, next ?? undefined]),
    );

    const d = decide(s, shown, ready);
    if (d.prepare) {
      const { action, clipFrame } = d.prepare;
      const v = els[action.id];
      // Never play() an element without its fetched blob: it has no source,
      // and nothing may download outside the intent rule and the budget.
      // That occurrence shows the base.
      if (v && v.preload !== "auto") {
        if (prepared) release();
      } else if (v && prepared !== action.id) {
        // Review N2: an element held paused on this very frame, decoded
        // (the warm pool leaves it there just before the join), already
        // shows the cut-in pixels: ready now, no seek. isPrimed reads the
        // element's real state.
        const primed = isPrimed(v, clipFrame, FPS);
        release();
        prepared = action.id;
        const current = currentPrepare(++prepareGen, action.id);
        warmed.delete(action.id);
        if (primed) ready = true;
        else v.currentTime = frameTime(clipFrame, FPS);
        root.dataset.primed = primed ? action.id : "";
        v.play().then(
          () =>
            onFirstFrame(v, () => {
              if (current()) ready = true;
            }),
          () => {
            if (current()) release();
          },
        );
      } else if (v && ready) {
        const drift = driftFrames(v.currentTime, clipFrame, FPS);
        if (Math.abs(drift) > MAX_DRIFT_FRAMES)
          v.currentTime = frameTime(clipFrame, FPS);
      }
    } else if (prepared) {
      release();
    }
    setShown(d.show);
  };

  const offTriggers = (() => {
    const frame = root.closest<HTMLElement>(".scene_frame");
    if (!frame) return null;
    // S5 kill switch: with FEATURE_HERO_S5_PHONE off the phone hotspot sends nothing.
    const hotspots = host.s5Phone?.()
      ? HOTSPOT_REACTIONS
      : Object.fromEntries(
          Object.entries(HOTSPOT_REACTIONS).filter(([, r]) => r !== "phone"),
        );
    return wireTriggers(frame, undefined, { hotspots });
  })();
  root.dataset.reactions = "ready";

  return {
    tick,
    freeze(on) {
      queue = setFrozen(queue, on);
      if (on) {
        leaveHero();
        abortAbandoned();
      }
      if (host.dead()) return;
      const action = prepared ? els[prepared] : undefined;
      if (on) action?.pause();
      else if (!document.hidden && action && ready && prepared) {
        // Same generation guard as the prepare path: a late rejection of
        // this resume must not release a newer prepare (review Low 3).
        const current = currentPrepare(prepareGen, prepared);
        void action.play().catch(() => {
          if (current()) release();
        });
      }
    },
    hidden() {
      leaveHero();
      release();
      setShown("base");
    },
    dispose() {
      saveLedger();
      disposed = true;
      offReaction();
      offHotspot();
      offTriggers?.();
      release();
      Object.values(els).forEach((v) => {
        v.pause();
        v.remove();
      });
      delete root.dataset.reactions;
    },
  };
}
