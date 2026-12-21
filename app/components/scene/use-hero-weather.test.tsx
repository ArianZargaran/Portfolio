import { renderHook } from "@testing-library/react";

import { useHeroWeather } from "./use-hero-pack";

let loaderData: unknown;
vi.mock("react-router", () => ({
  useRouteLoaderData: () => loaderData,
}));

describe("useHeroWeather", () => {
  it("is clear when the loader carries no weather (a clear visit's data is unchanged)", () => {
    loaderData = { features: {}, heroPack: "desk-coding-noon-any" };
    expect(renderHook(() => useHeroWeather()).result.current).toBe("clear");
    loaderData = undefined;
    expect(renderHook(() => useHeroWeather()).result.current).toBe("clear");
  });
  it.each(["cloudy", "rain", "storm", "snow", "fog"])(
    "passes %s through",
    (w) => {
      loaderData = { heroWeather: w };
      expect(renderHook(() => useHeroWeather()).result.current).toBe(w);
    },
  );
  it("an unknown value falls back to clear", () => {
    loaderData = { heroWeather: "hail" };
    expect(renderHook(() => useHeroWeather()).result.current).toBe("clear");
  });
});
