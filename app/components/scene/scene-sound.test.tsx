/* eslint-disable testing-library/no-container, testing-library/no-node-access --
   The toggle's placement (scene_stage, outside the frame) and its inline SVG
   have no roles; the test checks them directly. */
import "@testing-library/jest-dom/vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createRoutesStub } from "react-router";

import { heroFreeze, resetHeroFreezeForTests } from "~/scene/hero/freeze";
import { resetHeroGateForTests } from "~/scene/hero/net-gate-store";

import { createSoundscape } from "./ambient-engine";
import { SceneShell } from "./scene-shell";
import { soundEngineLoads } from "./scene-sound";

/* ---------- Minimal Web Audio fake ---------- */
type Ev = [string, number, number];
class FakeParam {
  value = 0;
  events: Ev[] = [];
  cancelScheduledValues(t: number) {
    this.events.push(["cancel", 0, t]);
  }
  setTargetAtTime(v: number, t: number) {
    this.value = v;
    this.events.push(["target", v, t]);
  }
  setValueAtTime(v: number, t: number) {
    this.events.push(["set", v, t]);
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.events.push(["linear", v, t]);
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    this.events.push(["exp", v, t]);
  }
}
class FakeNode {
  connections: unknown[] = [];
  connect(n: unknown) {
    this.connections.push(n);
    return n;
  }
  disconnect() {
    this.connections.length = 0;
  }
}
class FakeGain extends FakeNode {
  gain = new FakeParam();
}
class FakeFilter extends FakeNode {
  type = "lowpass";
  frequency = new FakeParam();
  Q = new FakeParam();
}
class FakeSource extends FakeNode {
  buffer: unknown = null;
  loop = false;
  frequency = new FakeParam();
  started: number[] = [];
  stopped: number[] = [];
  start(t = 0) {
    this.started.push(t);
  }
  stop(t = 0) {
    this.stopped.push(t);
  }
}
class FakeCompressor extends FakeNode {
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
}
const contexts: FakeAudioContext[] = [];
class FakeAudioContext {
  sampleRate = 48000;
  currentTime = 0;
  state: "running" | "suspended" | "closed" = "running";
  destination = new FakeNode();
  gains: FakeGain[] = [];
  sources: FakeSource[] = [];
  suspends = 0;
  resumes = 0;
  constructor() {
    contexts.push(this);
  }
  createGain() {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createBiquadFilter() {
    return new FakeFilter();
  }
  createBufferSource() {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  createOscillator() {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  createDynamicsCompressor() {
    return new FakeCompressor();
  }
  createBuffer(_ch: number, len: number) {
    const data = new Float32Array(len);
    return { getChannelData: () => data, length: len };
  }
  suspend() {
    this.suspends++;
    this.state = "suspended";
    return Promise.resolve();
  }
  resume() {
    this.resumes++;
    this.state = "running";
    return Promise.resolve();
  }
  close() {
    this.state = "closed";
    return Promise.resolve();
  }
}

const g = globalThis as unknown as { AudioContext?: unknown };
const originalAC = g.AudioContext;

function mockMatchMedia(matches: Record<string, boolean>) {
  window.matchMedia = ((q: string) => ({
    matches: matches[q] ?? false,
    media: q,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

async function mountHome(heroWeather = "clear", heroPack?: string) {
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => <SceneShell motion />,
      loader: () => ({ heroWeather, heroPack }),
    },
  ]);
  const view = render(<Stub initialEntries={["/"]} />);
  await screen.findAllByRole("navigation", { name: "Scene" });
  return view;
}

const soundButton = () =>
  screen.findByRole("button", { name: /ambient sound/i });

async function clickSound() {
  const btn = await soundButton();
  fireEvent.click(btn);
  return btn;
}

describe("opt-in ambient soundscape", () => {
  const originalMM = window.matchMedia;
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    contexts.length = 0;
    g.AudioContext = FakeAudioContext;
    window.localStorage.clear();
    resetHeroFreezeForTests();
    resetHeroGateForTests();
    Object.defineProperty(navigator, "connection", {
      configurable: true,
      value: { effectiveType: "4g" },
    });
    HTMLMediaElement.prototype.play = () => Promise.reject(new Error("no"));
    mockMatchMedia({ "(min-width: 1025px)": true });
  });
  afterEach(() => {
    vi.useRealTimers();
    window.matchMedia = originalMM;
    g.AudioContext = originalAC;
    Reflect.deleteProperty(navigator, "connection");
  });

  it("starts muted: no AudioContext and no engine load before a click", async () => {
    const loads = soundEngineLoads.count;
    await mountHome();
    const btn = await soundButton();
    expect(btn).toHaveAttribute("aria-pressed", "false");
    expect(btn).toHaveAccessibleName("Play ambient sound");
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(contexts).toHaveLength(0);
    expect(soundEngineLoads.count).toBe(loads);
  });

  it("is a native button placed beside the pause control, outside the frame", async () => {
    const { container } = await mountHome();
    const btn = await soundButton();
    expect(btn.tagName).toBe("BUTTON");
    expect(btn).toHaveAttribute("type", "button");
    expect(btn.parentElement).toHaveClass("scene_stage");
    expect(container.querySelector(".scene_frame .scene_sound")).toBeNull();
    expect(btn.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  for (const weather of ["clear", "cloudy", "rain", "storm"]) {
    it(`click plays the ${weather} soundscape and loads the engine once`, async () => {
      const loads = soundEngineLoads.count;
      await mountHome(weather);
      const btn = await clickSound();
      expect(btn).toHaveAttribute("aria-pressed", "true");
      expect(btn).toHaveAccessibleName("Mute ambient sound");
      await waitFor(() => expect(contexts).toHaveLength(1));
      expect(soundEngineLoads.count).toBe(loads + 1);
      // Master ramps up smoothly (target ramp), never jumps.
      const master = contexts[0].gains[0];
      expect(
        master.gain.events.some(([k, v]) => k === "target" && v === 1),
      ).toBe(true);
    });
  }

  for (const phase of [
    "dawn",
    "morning",
    "noon",
    "afternoon",
    "golden-hour",
    "dusk",
    "night",
  ]) {
    it(`plays for the ${phase} phase`, async () => {
      await mountHome("rain", phase);
      await clickSound();
      await waitFor(() => expect(contexts).toHaveLength(1));
      expect(contexts[0].state).toBe("running");
    });
  }

  it("clicking again mutes cleanly (ramp down, then suspend)", async () => {
    await mountHome("rain");
    const btn = await clickSound();
    await waitFor(() => expect(contexts).toHaveLength(1));
    await clickSound();
    expect(btn).toHaveAttribute("aria-pressed", "false");
    expect(btn).toHaveAccessibleName("Play ambient sound");
    const master = contexts[0].gains[0];
    expect(master.gain.events.at(-1)?.slice(0, 2)).toEqual(["target", 0]);
    expect(contexts[0].suspends).toBe(0); // not before the fade ends
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    expect(contexts[0].suspends).toBe(1);
    // Re-enable reuses the same context.
    await clickSound();
    expect(contexts).toHaveLength(1);
    expect(btn).toHaveAttribute("aria-pressed", "true");
  });

  it("fades out and suspends while the hero is paused, resumes on play", async () => {
    await mountHome("rain");
    await clickSound();
    await waitFor(() => expect(contexts).toHaveLength(1));
    const pause = screen.getByRole("button", { name: "Pause animation" });
    fireEvent.click(pause);
    expect(heroFreeze().get()).toBe(true);
    const duck = contexts[0].gains[1];
    expect(duck.gain.events.at(-1)?.slice(0, 2)).toEqual(["target", 0]);
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    expect(contexts[0].state).toBe("suspended");
    fireEvent.click(pause);
    expect(duck.gain.events.at(-1)?.slice(0, 2)).toEqual(["target", 1]);
    expect(contexts[0].state).toBe("running");
  });

  it("does not resume on unpause if the visitor muted meanwhile", async () => {
    await mountHome("rain");
    const btn = await clickSound();
    await waitFor(() => expect(contexts).toHaveLength(1));
    const pause = screen.getByRole("button", { name: "Pause animation" });
    fireEvent.click(pause);
    await clickSound();
    fireEvent.click(pause);
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    expect(btn).toHaveAttribute("aria-pressed", "false");
    expect(contexts[0].gains[0].gain.value).toBe(0);
  });

  it("suspends while the tab is hidden and resumes when visible", async () => {
    await mountHome("storm");
    await clickSound();
    await waitFor(() => expect(contexts).toHaveLength(1));
    const hidden = vi.spyOn(document, "hidden", "get");
    hidden.mockReturnValue(true);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(contexts[0].gains[1].gain.events.at(-1)?.slice(0, 2)).toEqual([
      "target",
      0,
    ]);
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    expect(contexts[0].state).toBe("suspended");
    hidden.mockReturnValue(false);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(contexts[0].state).toBe("running");
    hidden.mockRestore();
  });

  it("closes the AudioContext and clears timers on unmount", async () => {
    const view = await mountHome("storm");
    await clickSound();
    await waitFor(() => expect(contexts).toHaveLength(1));
    view.unmount();
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(contexts[0].state).toBe("closed");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("is a no-op when Web Audio is unavailable", async () => {
    g.AudioContext = undefined;
    await mountHome("rain");
    const btn = await clickSound();
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(contexts).toHaveLength(0);
    expect(btn).toBeInTheDocument();
    // Review N3: the toggle must not claim to be on when nothing can play.
    expect(btn).toHaveAttribute("aria-pressed", "false");
    expect(btn).toHaveAccessibleName("Play ambient sound");
    fireEvent.click(btn);
    expect(btn).toHaveAttribute("aria-pressed", "false");
  });

  it("stays muted when only webkitAudioContext is missing too", async () => {
    g.AudioContext = undefined;
    (g as { webkitAudioContext?: unknown }).webkitAudioContext = undefined;
    await mountHome();
    const btn = await clickSound();
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(btn).toHaveAttribute("aria-pressed", "false");
  });

  it("returns to muted when the AudioContext constructor throws", async () => {
    g.AudioContext = class {
      constructor() {
        throw new Error("audio blocked");
      }
    };
    await mountHome();
    const btn = await clickSound();
    await waitFor(() => expect(btn).toHaveAttribute("aria-pressed", "false"));
    expect(btn).toHaveAccessibleName("Play ambient sound");
    expect(contexts).toHaveLength(0);
  });

  it("is not rendered on zoomed content routes", async () => {
    const Stub = createRoutesStub([
      {
        path: "/work",
        Component: () => <SceneShell decorative focus="laptop" />,
      },
    ]);
    render(<Stub initialEntries={["/work"]} />);
    await screen.findAllByRole("navigation", { name: "Scene" });
    expect(
      screen.queryByRole("button", { name: /ambient sound/i }),
    ).not.toBeInTheDocument();
  });
});

describe("ambient engine synthesis", () => {
  it("schedules rain drops and storm thunder ahead on the audio clock", () => {
    const rain = new FakeAudioContext();
    createSoundscape(rain as unknown as BaseAudioContext, {
      weather: "rain",
      preSchedule: 20,
    });
    const rainShots = rain.sources.filter((s) => s.stopped.length).length;
    const storm = new FakeAudioContext();
    createSoundscape(storm as unknown as BaseAudioContext, {
      weather: "storm",
      preSchedule: 20,
    });
    const clear = new FakeAudioContext();
    createSoundscape(clear as unknown as BaseAudioContext, {
      weather: "clear",
      preSchedule: 20,
    });
    expect(rainShots).toBeGreaterThan(10);
    expect(
      storm.sources.filter((s) => s.stopped.length).length,
    ).toBeGreaterThan(rainShots);
    // Clear: only the occasional keyboard bursts, no drops.
    expect(clear.sources.filter((s) => s.stopped.length).length).toBeLessThan(
      rainShots,
    );
    // Offline renders start audible.
    expect(rain.gains[0].gain.value).toBe(1);
  });

  it("crossfades layers when the weather changes", () => {
    const ctx = new FakeAudioContext();
    const e = createSoundscape(ctx as unknown as BaseAudioContext, {
      weather: "clear",
    });
    const before = ctx.gains.map((x) => x.gain.events.length);
    e.setScene("rain", "night");
    const changed = ctx.gains.filter(
      (x, i) => x.gain.events.length > before[i],
    );
    expect(changed.length).toBeGreaterThanOrEqual(3);
    for (const c of changed) expect(c.gain.events.at(-1)?.[0]).toBe("target");
  });
});
