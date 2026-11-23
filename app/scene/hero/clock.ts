/**
 * The scene's single shared clock (motion.spec.yaml, independent_layers.runtime):
 * one `t` in seconds since load; every layer derives its phase from it,
 * `phase = (t mod period) / period`. Pausing (tab hidden) stops `t`.
 * No layer keeps its own timer.
 */

/** Positive modulo (JS `%` keeps the sign of the dividend). */
export const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** Phase in [0, 1) of a layer with the given period. */
export const phase = (t: number, periodS: number): number =>
  mod(t, periodS) / periodS;

/** Cloud band: independent 72 s layer (scene.spec motion, 3 x 24 s). */
export const CLOUD_PERIOD_S = 72;
/** Spec master loop. The locked character loop is 18 s; see docs/hero-encoding.md. */
export const SPEC_MASTER_PERIOD_S = 24;

export interface SceneClock {
  /** Seconds since start, excluding paused time. */
  now(): number;
  pause(): void;
  resume(): void;
  readonly paused: boolean;
}

/**
 * Clock over a monotonic millisecond source (performance.now in the browser;
 * injectable for tests).
 */
export function createClock(
  source: () => number = () => performance.now(),
): SceneClock {
  const start = source();
  let pausedAt: number | null = null;
  let pausedTotal = 0;
  return {
    now() {
      const at = pausedAt ?? source();
      return (at - start - pausedTotal) / 1000;
    },
    pause() {
      if (pausedAt === null) pausedAt = source();
    },
    resume() {
      if (pausedAt !== null) {
        pausedTotal += source() - pausedAt;
        pausedAt = null;
      }
    },
    get paused() {
      return pausedAt !== null;
    },
  };
}

/**
 * The one frame tolerance (in frames) for every clock-to-frame conversion:
 * `absFrameAt`, the frame-quantized cooldowns (reactions.ts) and the warm
 * pool's primed check (warm.ts). It only absorbs floating-point error
 * (a clock time computed as k / fps can land a hair under frame k); at
 * 12 fps it is 83 ns, far below any real tick. Before, absFrameAt used
 * 1e-9 and the other two 1e-6, so a time between the two tolerances below
 * a boundary was frame k-1 for the schedule but frame k for the cooldown
 * arithmetic (leftover note; unified on the larger, tested value).
 */
export const FRAME_EPS = 1e-6;

export const absFrameAt = (t: number, fps: number): number =>
  Math.floor(t * fps + FRAME_EPS);

/** Wanted media time for a frame: the middle of the frame, so rounding never lands on a neighbour. */
export const frameTime = (frame: number, fps: number): number =>
  (frame + 0.5) / fps;

/** Signed drift in frames between a video's time and the wanted frame (wrap-aware for loops). */
export function driftFrames(
  mediaTime: number,
  wantedFrame: number,
  fps: number,
  loopFrames?: number,
): number {
  let d = mediaTime * fps - (wantedFrame + 0.5);
  if (loopFrames) d = mod(d + loopFrames / 2, loopFrames) - loopFrames / 2;
  return d;
}
