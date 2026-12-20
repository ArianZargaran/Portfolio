/* eslint-disable testing-library/no-container, testing-library/no-node-access --
   The hero clips are aria-hidden <video>s with no role or text, so Testing
   Library queries cannot reach them; this test checks which one is mounted
   and which files it asks for. */
/* HeroMount with a time-of-day phase (v4 render, Ari t1121u): the phase's
   own pack is loaded only when the player is about to mount, the loop is
   fetched from that phase's folder, no other phase is touched, and a phase
   change remounts onto the new pack. */
import { act, render } from "@testing-library/react";

import { resetHeroGateForTests } from "~/scene/hero/net-gate-store";

import { HeroMount } from "./hero-mount";

function mockMatchMedia(matches: Record<string, boolean>) {
  window.matchMedia = ((q: string) => ({
    matches: matches[q] ?? false,
    media: q,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

const flush = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 400));
  });
};

/** Flushes until the player is mounted (a cold dynamic import can take a while). */
const mounted = async (c: HTMLElement, phase?: string) => {
  for (let i = 0; i < 20; i++) {
    const hero = c.querySelector<HTMLElement>(".hero");
    if (hero && (!phase || hero.dataset.phase === phase)) return;
    await flush();
  }
};

describe("HeroMount motion (time-of-day phase)", () => {
  const original = window.matchMedia;
  let requested: string[];
  beforeEach(() => {
    resetHeroGateForTests();
    Object.defineProperty(navigator, "connection", {
      configurable: true,
      value: { effectiveType: "4g" },
    });
    HTMLMediaElement.prototype.play = () =>
      Promise.reject(new Error("no media"));
    HTMLMediaElement.prototype.pause = vi.fn();
    requested = [];
    globalThis.fetch = vi.fn((input: RequestInfo | URL) => {
      requested.push(String(input));
      return new Promise<Response>(() => undefined);
    }) as typeof fetch;
  });
  afterEach(() => {
    window.matchMedia = original;
    Reflect.deleteProperty(navigator, "connection");
  });

  it.each(["dawn", "noon", "night"] as const)(
    "%s: mounts the player on that phase and fetches the loop from that phase's folder only",
    async (phase) => {
      mockMatchMedia({ "(min-width: 1025px)": true });
      const { container } = render(<HeroMount motion={phase} />);
      await mounted(container, phase);
      expect(container.querySelector(".hero")).toHaveAttribute(
        "data-phase",
        phase,
      );
      expect(requested.length).toBeGreaterThan(0);
      for (const u of requested) {
        expect(u).toContain("/media/" + phase + "/");
        expect(u).toMatch(/typing\.(av1|h264)\.mp4$/);
      }
    },
  );

  it("defaults to dusk: the locked loop, no phase folder", async () => {
    mockMatchMedia({ "(min-width: 1025px)": true });
    const { container } = render(<HeroMount />);
    await mounted(container, "dusk");
    expect(container.querySelector(".hero")).toHaveAttribute(
      "data-phase",
      "dusk",
    );
    expect(requested.length).toBeGreaterThan(0);
    for (const u of requested) expect(u).not.toMatch(/\/media\/[a-z-]+\//);
  });

  it("requests nothing for a non-dusk phase under reduced motion or on tablet/mobile", async () => {
    mockMatchMedia({
      "(min-width: 1025px)": true,
      "(prefers-reduced-motion: reduce)": true,
    });
    const view = render(<HeroMount motion="noon" />);
    await flush();
    expect(view.container.querySelector("video")).toBeNull();
    view.unmount();
    mockMatchMedia({ "(min-width: 1025px)": false });
    const utils = render(<HeroMount motion="night" />);
    await flush();
    expect(utils.container.querySelector("video")).toBeNull();
    expect(requested).toEqual([]);
  });

  it("a phase change remounts the player onto the new pack: one hero, the new phase's loop", async () => {
    mockMatchMedia({ "(min-width: 1025px)": true });
    const { container, rerender } = render(<HeroMount motion="noon" />);
    await mounted(container, "noon");
    expect(container.querySelector(".hero")).toHaveAttribute(
      "data-phase",
      "noon",
    );
    requested.length = 0;
    rerender(<HeroMount motion="night" />);
    await mounted(container, "night");
    expect(container.querySelectorAll(".hero")).toHaveLength(1);
    expect(container.querySelector(".hero")).toHaveAttribute(
      "data-phase",
      "night",
    );
    expect(requested.length).toBeGreaterThan(0);
    for (const u of requested) expect(u).toContain("/media/night/");
  });
});
