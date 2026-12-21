import { act, render, screen } from "@testing-library/react";

import { resetHeroFreezeForTests } from "~/scene/hero/freeze";
import { resetHeroGateForTests } from "~/scene/hero/net-gate-store";
import type { Weather } from "~/scene/vocab";

import { WeatherMount } from "./weather-mount";

/* The overlay chunk is stubbed: these tests are about WHEN the mount loads
   and mounts it and in which mode (the painting is weather-engine.ts, tested
   through the live browser captures). */
const loaded = vi.fn();
vi.mock("./hero-weather-overlay", () => {
  loaded();
  return {
    default: (p: {
      kind: string;
      storm?: boolean;
      phase: string;
      mode: string;
    }) => (
      <div
        data-testid="wx"
        data-kind={p.kind}
        data-storm={String(!!p.storm)}
        data-phase={p.phase}
        data-mode={p.mode}
      />
    ),
  };
});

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
const LAPTOP = { "(min-width: 1025px)": true };

describe("WeatherMount", () => {
  const original = window.matchMedia;
  beforeEach(() => {
    loaded.mockClear();
    resetHeroGateForTests();
    resetHeroFreezeForTests();
    window.localStorage.clear();
    Object.defineProperty(navigator, "connection", {
      configurable: true,
      value: { effectiveType: "4g" },
    });
    mockMatchMedia(LAPTOP);
  });
  afterEach(() => {
    window.matchMedia = original;
    Reflect.deleteProperty(navigator, "connection");
  });

  it("clear weather renders nothing and never loads the overlay chunk", async () => {
    // (the stubbed module is only evaluated by a dynamic import())
    const { container } = render(<WeatherMount weather="clear" phase="noon" />);
    await flush();
    await flush();
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId("wx")).not.toBeInTheDocument();
    expect(loaded).not.toHaveBeenCalled();
  });

  it.each(["snow", "fog"] as Weather[])(
    "%s (not painted yet) renders nothing and loads nothing",
    async (w) => {
      const { container } = render(<WeatherMount weather={w} phase="dusk" />);
      await flush();
      expect(container).toBeEmptyDOMElement();
      expect(loaded).not.toHaveBeenCalled();
    },
  );

  it("cloudy mounts the overlay after load + idle, not before", async () => {
    render(<WeatherMount weather="cloudy" phase="noon" />);
    expect(screen.queryByTestId("wx")).not.toBeInTheDocument(); // first render / SSR parity
    await flush();
    await flush();
    const wx = screen.getByTestId("wx");
    expect(wx).toHaveAttribute("data-kind", "cloudy");
    expect(wx).toHaveAttribute("data-phase", "noon");
    expect(wx).toHaveAttribute("data-storm", "false");
    expect(loaded).toHaveBeenCalledTimes(1);
  });

  it("rain mounts the rain overlay; storm mounts it as the heavier storm", async () => {
    const view = render(<WeatherMount weather="rain" phase="night" />);
    await flush();
    await flush();
    expect(screen.getByTestId("wx")).toHaveAttribute("data-kind", "rain");
    expect(screen.getByTestId("wx")).toHaveAttribute("data-storm", "false");
    view.unmount();
    render(<WeatherMount weather="storm" phase="night" />);
    await flush();
    await flush();
    expect(screen.getByTestId("wx")).toHaveAttribute("data-kind", "rain");
    expect(screen.getByTestId("wx")).toHaveAttribute("data-storm", "true");
  });

  it("prefers-reduced-motion: the overlay still mounts, as one static frame", async () => {
    mockMatchMedia({ ...LAPTOP, "(prefers-reduced-motion: reduce)": true });
    render(<WeatherMount weather="rain" phase="dusk" />);
    await flush();
    await flush();
    expect(screen.getByTestId("wx")).toHaveAttribute("data-mode", "static");
  });

  it("the tablet / mobile compositions get no overlay (different window)", async () => {
    mockMatchMedia({ "(min-width: 1025px)": false });
    const { container } = render(<WeatherMount weather="rain" phase="noon" />);
    await flush();
    await flush();
    expect(container).toBeEmptyDOMElement();
    expect(loaded).not.toHaveBeenCalled();
  });

  it("unmounting before load + idle cancels the mount (nothing loads)", async () => {
    const view = render(<WeatherMount weather="rain" phase="noon" />);
    view.unmount();
    await flush();
    expect(loaded).not.toHaveBeenCalled();
  });
});
