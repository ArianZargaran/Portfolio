/* eslint-disable testing-library/no-container, testing-library/no-node-access --
   The hero clips are aria-hidden <video>s with no role or text; this test
   checks which of them the player fetches and plays. */
/* Time-of-day packs (v4 render, Ari t1121u): the player plays the clips of
   the hero's phase, fetches nothing from any other phase, stays inside the
   per-visit budget, and swaps cleanly when the phase changes. */
import { act } from "@testing-library/react";

import { actionsFor } from "~/scene/hero/actions";
import { VISIT_BUDGET_BYTES } from "~/scene/hero/caps";
import { loadPhaseMedia } from "~/scene/hero/phase-media";
import {
  heroHotspot,
  intentHeroReaction,
  requestHeroReaction,
} from "~/scene/hero/reaction-bus";
import type { HeroMotionId } from "~/scene/hero-packs";

import HeroPlayer from "./hero-player";
import {
  clipEl,
  installFakeNet,
  mountHero,
  registerPhase,
  settle,
  type FakeNet,
} from "./hero-player.harness";

const PHASES = [
  "dawn",
  "morning",
  "noon",
  "afternoon",
  "golden-hour",
  "night",
] as const satisfies readonly HeroMotionId[];

let net: FakeNet;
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
  HTMLMediaElement.prototype.play = () => Promise.resolve();
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.load = vi.fn();
  // happy-dom can't play AV1: "" -> the player picks H.264 (the last source).
  HTMLMediaElement.prototype.canPlayType = () => "";
});
afterEach(() => {
  HTMLMediaElement.prototype.canPlayType = originalCanPlay;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));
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
const phone = () => {
  act(() => heroHotspot("phone", "intent"));
  act(() => intentHeroReaction("phone"));
  act(() => heroHotspot("phone", "visit"));
  act(() => requestHeroReaction("phone"));
};
const inPhase = (phase: string) => (src: string) =>
  src.includes("/media/" + phase + "/");

describe.each(PHASES)("HeroPlayer with the %s pack", (phase) => {
  it("plays the phase's typing loop, tags the root with the phase, and appends the same 31 action clips", async () => {
    const media = await loadPhaseMedia(phase);
    registerPhase(media);
    const { container, root } = await mountHero(<HeroPlayer media={media} />);
    expect(root.dataset.phase).toBe(phase);
    expect(root.dataset.state).toBe("live");
    expect(root.dataset.reactions).toBe("ready");
    // The loop is the only fetch: the phase's own H.264 file, charged at its size.
    expect(net.calls).toHaveLength(1);
    expect(net.calls[0].id).toBe("typing");
    expect(inPhase(phase)(net.calls[0].src)).toBe(true);
    expect(net.calls[0].src).toMatch(/typing\.h264\.mp4$/);
    expect(Number(root.dataset.bytes)).toBe(media.base.clip.sources[1].bytes);
    expect(container.querySelectorAll("video")).toHaveLength(32);
    expect(clipEl(container, "s1b.k36")).not.toHaveAttribute("src");
  });

  it("a poster glance fetches the phase's S1a variant and the phone fetches its S5, nothing from another phase, inside the visit budget", async () => {
    const media = await loadPhaseMedia(phase);
    registerPhase(media);
    const acts = actionsFor(media);
    const { root } = await mountHero(<HeroPlayer media={media} s5Phone />);
    glance();
    await run(4_000);
    phone();
    await run(4_000);
    const fetched = net.fetched();
    expect(fetched.filter((id) => id.startsWith("s1a."))).toHaveLength(1);
    expect(fetched.filter((id) => id.startsWith("s5."))).toHaveLength(1);
    // Every request is for this phase's folder; the byte total is the loop
    // plus the clips that were fetched, at this phase's sizes.
    expect(net.calls.every((c) => inPhase(phase)(c.src))).toBe(true);
    const want = net.calls.reduce(
      (n, c) =>
        n +
        (c.id === "typing"
          ? media.base.clip.sources[1].bytes
          : acts[c.id as keyof typeof acts].clip.sources[1].bytes),
      0,
    );
    expect(Number(root.dataset.bytes)).toBe(want);
    expect(want).toBeLessThanOrEqual(VISIT_BUDGET_BYTES.h264);
  });
});

describe("phase swap", () => {
  it("a keyed remount onto another phase disposes the old blobs and fetches only the new phase", async () => {
    const noon = await loadPhaseMedia("noon");
    const night = await loadPhaseMedia("night");
    registerPhase(noon);
    registerPhase(night);
    const { rerender, container } = await mountHero(
      <HeroPlayer key="noon" media={noon} />,
    );
    glance();
    await run(4_000);
    expect(net.calls.length).toBeGreaterThan(1);
    expect(net.calls.every((c) => inPhase("noon")(c.src))).toBe(true);
    const revoked = vi.mocked(URL.revokeObjectURL).mock.calls.length;
    net.calls.length = 0;

    rerender(<HeroPlayer key="night" media={night} />);
    await settle(8);
    const root = container.querySelector<HTMLElement>(".hero")!;
    expect(root.dataset.phase).toBe("night");
    // The noon blobs (loop + glance clip) were revoked, not leaked.
    expect(
      vi.mocked(URL.revokeObjectURL).mock.calls.length,
    ).toBeGreaterThanOrEqual(revoked + 2);
    // Only the night loop was fetched, against a fresh budget.
    expect(net.fetched()).toEqual(["typing"]);
    expect(inPhase("night")(net.calls[0].src)).toBe(true);
    expect(Number(root.dataset.bytes)).toBe(night.base.clip.sources[1].bytes);
    // One <video> set: the old player's elements are gone.
    expect(container.querySelectorAll('video[data-clip="base"]')).toHaveLength(
      1,
    );
    expect(container.querySelectorAll(".hero")).toHaveLength(1);
  });
});
