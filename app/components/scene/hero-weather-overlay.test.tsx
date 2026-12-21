import { act, render } from "@testing-library/react";

import type { WeatherEngineOptions } from "~/scene/weather/weather-engine";

import HeroWeatherOverlay from "./hero-weather-overlay";

/* The engine (Canvas2D painting) is stubbed; this tests the component's
   contract with it: options passed, lifetime, mode changes, ready flag. */
const engines: {
  opts: WeatherEngineOptions;
  setMode: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
}[] = [];
vi.mock("~/scene/weather/weather-engine", () => ({
  createWeatherEngine: (opts: WeatherEngineOptions) => {
    const e = { opts, setMode: vi.fn(), destroy: vi.fn(), renderAt: vi.fn() };
    engines.push(e);
    return e;
  },
}));

beforeEach(() => {
  engines.length = 0;
});

/* eslint-disable testing-library/no-container, testing-library/no-node-access --
   The overlay is aria-hidden canvases with no role or text. */
describe("HeroWeatherOverlay", () => {
  it("is aria-hidden with two canvases, and tags weather, phase and mode", () => {
    const { container } = render(
      <HeroWeatherOverlay phase="noon" kind="rain" mode="live" />,
    );
    const root = container.querySelector(".wx")!;
    expect(root).toHaveAttribute("aria-hidden", "true");
    expect(root).toHaveAttribute("data-weather", "rain");
    expect(root).toHaveAttribute("data-phase", "noon");
    expect(root).toHaveAttribute("data-mode", "live");
    expect(root.querySelectorAll("canvas")).toHaveLength(2);
  });

  it("storm is tagged storm and creates the engine with storm on", () => {
    const { container } = render(
      <HeroWeatherOverlay phase="night" kind="rain" storm mode="live" />,
    );
    expect(container.querySelector(".wx")).toHaveAttribute(
      "data-weather",
      "storm",
    );
    expect(engines).toHaveLength(1);
    expect(engines[0].opts.storm).toBe(true);
    expect(engines[0].opts.kind).toBe("rain");
  });

  it("reduced motion: the engine starts in static mode (one frame, no loop)", () => {
    render(<HeroWeatherOverlay phase="dusk" kind="cloudy" mode="static" />);
    expect(engines).toHaveLength(1);
    expect(engines[0].opts.mode).toBe("static");
  });

  it("marks itself ready once the engine drew its first frame", () => {
    const { container } = render(
      <HeroWeatherOverlay phase="noon" kind="cloudy" mode="live" />,
    );
    expect(container.querySelector(".wx")).not.toHaveAttribute("data-ready");
    act(() => engines[0].opts.onReady?.());
    expect(container.querySelector(".wx")).toHaveAttribute("data-ready");
  });

  it("a mode change (freeze) goes to the same engine, it is not rebuilt", () => {
    const { rerender } = render(
      <HeroWeatherOverlay phase="noon" kind="rain" mode="live" />,
    );
    rerender(<HeroWeatherOverlay phase="noon" kind="rain" mode="paused" />);
    expect(engines).toHaveLength(1);
    expect(engines[0].setMode).toHaveBeenLastCalledWith("paused");
    expect(engines[0].destroy).not.toHaveBeenCalled();
  });

  it("unmount destroys the engine (cancels the frame loop, frees the canvases)", () => {
    const view = render(
      <HeroWeatherOverlay phase="noon" kind="rain" mode="live" />,
    );
    view.unmount();
    expect(engines[0].destroy).toHaveBeenCalledTimes(1);
  });

  it("a phase change rebuilds the engine for the new phase and destroys the old one", () => {
    const { rerender } = render(
      <HeroWeatherOverlay phase="noon" kind="rain" mode="live" />,
    );
    rerender(<HeroWeatherOverlay phase="night" kind="rain" mode="live" />);
    expect(engines).toHaveLength(2);
    expect(engines[0].destroy).toHaveBeenCalledTimes(1);
    expect(engines[1].opts.phase).toBe("night");
  });
});
