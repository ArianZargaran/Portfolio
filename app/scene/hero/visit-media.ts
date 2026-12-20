/**
 * Per-visit hero media (resize-refreeze fix, Ari t1038s5660).
 *
 * "Per visit" means this page load (the SPA session): the byte budget, the
 * fetch-once clip store and the loop source the browser picked live here,
 * at module level, not inside the player's mount effect. The player
 * unmounts whenever motion stops being allowed (the window narrows below
 * the 1025 px laptop breakpoint, reduced motion turns on) or the scene
 * leaves the page (a hotspot opens a content page); before, each remount
 * created a fresh budget and store, so returning re-downloaded the loop
 * (with the HTTP cache off) and reset `data-bytes`, which also let a visit
 * spend its cap more than once. Now a remount re-attaches the blobs it
 * already has, joins any fetch still in flight, and keeps charging the
 * same budget, so 954,368 B AV1 / 1,224,704 B H.264 hold for the whole
 * page load.
 *
 * One phase per visit: the visit's media belongs to the phase whose clip
 * pack it fetches (phase-media.ts). If the hero's phase changes within the
 * page load (the visitor comes back to home after the hour turned, or the
 * scene state changes), the old phase's store is disposed (in-flight fetches
 * aborted, every blob revoked: no old video buffer outlives its pack) and
 * the new phase starts with its own budget; the reaction ledger carries over.
 *
 * Nothing here is persisted: a reload or a new tab is a new visit with a
 * new budget (and a new network gate decision). The blobs are kept until
 * the page goes away (at most the visit's budget, < 1 MB).
 *
 * The reaction ledger (hero polish, Ari t1040s5679) lives here too: the
 * reactions engine saves its cooldown starts and the E2 egg's first visit
 * when it is disposed and the next engine of the visit restores them, so a
 * remount no longer resets the 30 s same-reaction cooldown, the 6 s gap,
 * the 6-per-minute cap or a poster visit the egg is waiting on. Only the
 * type is here (the logic is in the lazy reactions chunk).
 */
import type { HeroMotionId } from "../hero-packs";

import type { ClipSource } from "./base-loop";
import { createBudget, type Budget } from "./budget";
import { createClipStore, type ClipStore } from "./clip-store";

export interface VisitMedia {
  /** The phase whose clip pack this visit's budget and store belong to. */
  phase: HeroMotionId;
  budget: Budget;
  store: ClipStore;
  /** The loop source in use (after any AV1 -> H.264 fallback), once picked. */
  source?: ClipSource;
  /** Reaction ledger saved by the last disposed reactions engine. */
  ledger?: VisitLedger;
}

/**
 * Cooldown starts and the egg's first visit, as AGES in seconds of the
 * saved engine's clock at `at` (page time, seconds): clock times don't
 * carry over, each mount has its own clock starting at 0.
 */
export interface VisitLedger {
  at: number;
  /** Age of each cooldown key's last start (every key, for once-per-visit). */
  lastStart: Partial<Record<string, number>>;
  /** Ages of the starts of the last minute, oldest first. */
  starts: number[];
  /** Age of the E2 poster visit the egg is waiting on, if any. */
  eggFirst?: number;
}

let visit: VisitMedia | undefined;

/** This page load's hero media for a phase (created on first use, client only). */
export function heroVisitMedia(phase: HeroMotionId = "dusk"): VisitMedia {
  if (visit && visit.phase !== phase) {
    const { store, ledger } = visit;
    store.dispose();
    visit = { phase, budget: createBudget(), store: createClipStore(), ledger };
  }
  visit ??= { phase, budget: createBudget(), store: createClipStore() };
  return visit;
}

/** Tests only: a new visit (aborts fetches, revokes blobs). */
export function resetHeroVisitForTests(): void {
  visit?.store.dispose();
  visit = undefined;
}
