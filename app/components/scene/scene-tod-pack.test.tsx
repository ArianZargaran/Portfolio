import { DEFAULT_FEATURES } from "~/features";
import type { HeroPack } from "~/scene/hero-packs";

import { hydrate, ssr } from "../../../test/ssr-harness";

import baseline from "./__fixtures__/scene-ssr.f957824.json";
import { SceneShell } from "./scene-shell";

/* Time of day (t1046s5717): what a FUTURE still-only pack does, with the
   registry extended the way a new entry would extend it (one object). */

const MORNING: HeroPack = vi.hoisted(() => ({
  id: "desk-coding-morning-any",
  serves: {
    base: "home-office",
    spot: "desk",
    activity: "coding",
    time: "morning",
    weather: "*",
  },
  laptop: {
    srcSet: [
      { src: "/scene/test.morning/laptop-960.webp", width: 960 },
      { src: "/scene/test.morning/laptop-1440.webp", width: 1440 },
    ],
    alt: "Painted scene in the morning (test pack)",
  },
  motion: null,
  lock: "TEST",
}));

vi.mock("~/scene/hero-packs", async (orig) => {
  const real = await orig<typeof import("~/scene/hero-packs")>();
  const registry = [...real.HERO_PACKS, MORNING];
  return {
    ...real,
    HERO_PACKS: registry,
    heroPackById: (id: string | null | undefined) =>
      real.heroPackById(id, registry),
  };
});

const HeroMount = vi.hoisted(() => vi.fn(() => null));
vi.mock("~/components/scene/hero-mount", () => ({ HeroMount }));

const pages = [
  { path: "/", element: <SceneShell motion /> },
  { path: "/work", element: <SceneShell focus="laptop" decorative /> },
];
const features = DEFAULT_FEATURES;

describe("a still-only pack (motion: null)", () => {
  beforeEach(() => HeroMount.mockClear());

  it("swaps only the laptop still and its alt; tablet/mobile keep the collage", async () => {
    const { html } = await ssr("/", { features, heroPack: MORNING.id }, pages);
    expect(html).toContain(
      'src="/scene/test.morning/laptop-1440.webp" srcSet="/scene/test.morning/laptop-960.webp 960w, /scene/test.morning/laptop-1440.webp 1440w"',
    );
    expect(html).toContain(
      'aria-label="Painted scene in the morning (test pack)"',
    );
    expect(html).not.toContain("home-office.desk.coding.dusk.clear/laptop");
    const collage = (s: string) =>
      [...s.matchAll(/<source [^>]*>/g)].map((m) => m[0]);
    expect(collage(html)).toEqual(collage(baseline["/"]));
    expect(collage(html)).toHaveLength(2);
    // The tablet/mobile alt labels are untouched.
    const labels = (s: string) =>
      [...s.matchAll(/data-breakpoint="(tablet|mobile)"/g)].length;
    expect(labels(html)).toBe(2);
    expect(
      html.replace(
        /aria-label="[^"]*" class="scene-still_alt scene-still_alt--laptop"/,
        "",
      ),
    ).toContain("Painted scene at dusk: Arian sits in a red gaming chair");
  });

  it("never mounts the dusk player (or its pause UI) over another painting", async () => {
    const data = { features, heroPack: MORNING.id };
    const { html, loaderData } = await ssr("/", data, pages);
    const h = await hydrate("/", data, pages, html, loaderData);
    expect(h.errors).toEqual([]);
    expect(HeroMount).not.toHaveBeenCalled();
    expect(h.container.querySelector("[role=group]")).toBeNull();
    h.cleanup();
  });

  it("the dusk pack still mounts the player, in the same registry", async () => {
    const data = { features, heroPack: "desk-coding-dusk-clear" };
    const { html, loaderData } = await ssr("/", data, pages);
    expect(html).toBe(baseline["/"]);
    const h = await hydrate("/", data, pages, html, loaderData);
    expect(HeroMount).toHaveBeenCalled();
    h.cleanup();
  });

  it("deep links zoom into the same still the pack paints", async () => {
    const { html } = await ssr(
      "/work",
      { features, heroPack: MORNING.id },
      pages,
    );
    expect(html).toContain("/scene/test.morning/laptop-1440.webp");
    expect(html).toContain('class="scene scene--zoomed"');
  });
});
