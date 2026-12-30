import { DEFAULT_FEATURES } from "~/features";
import { FALLBACK_HERO_PACK, HERO_PACKS } from "~/scene/hero-packs";

import { hydrate, ssr } from "../../../test/ssr-harness";

import baseline from "./__fixtures__/scene-ssr.interim.json";
import { SceneShell } from "./scene-shell";

/* Time of day: the six real desk packs (t1051s5818 / t1051s5828; they play
   their own v4 clips since t1121u) in the server HTML. Each swaps the V12
   still and its alt at every viewport, mounts the player for ITS phase (never
   the dusk one), and otherwise matches the saved dusk markup byte for byte. */

const STILL_PACKS = HERO_PACKS.slice(1);
const MORNING = STILL_PACKS.find((p) => p.serves.time === "morning")!;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

const HeroMount = vi.hoisted(() =>
  vi.fn((props: { motion?: string }) => (props ? null : null)),
);
vi.mock("~/components/scene/hero-mount", () => ({ HeroMount }));

const pages = [
  { path: "/", element: <SceneShell motion /> },
  { path: "/work", element: <SceneShell focus="laptop" decorative /> },
];
const features = DEFAULT_FEATURES;

describe("the six desk packs (each plays its own phase)", () => {
  beforeEach(() => HeroMount.mockClear());

  it("are exactly six, one per non-dusk phase", () => {
    expect(STILL_PACKS.map((p) => p.serves.time)).toEqual([
      "dawn",
      "morning",
      "noon",
      "afternoon",
      "golden-hour",
      "night",
    ]);
  });

  it.each(STILL_PACKS.map((p) => [p.id, p] as const))(
    "%s: SSR carries its 1440 src, its 960w/1440w srcSet and its alt; at every viewport",
    async (_id, pack) => {
      const { html } = await ssr("/", { features, heroPack: pack.id }, pages);
      const [s960, s1440] = pack.laptop.srcSet;
      expect(html).toContain(
        `src="${s1440.src}" srcSet="${s960.src} 960w, ${s1440.src} 1440w"`,
      );
      expect(html).toContain(`aria-label="${esc(pack.laptop.alt)}"`);
      expect(html).not.toContain("home-office.desk.coding.dusk.clear/laptop");
      // No per-breakpoint sources: every viewport uses the pack's V12 still.
      const sources = (s: string) =>
        [...s.matchAll(/<source [^>]*>/g)].map((m) => m[0]);
      expect(sources(html)).toEqual(sources(baseline["/"]));
      expect(sources(html)).toHaveLength(0);
      expect(html).not.toContain("home-office.desk.coding.dusk.clear.v3.2");
      expect(html).not.toContain("city skyline");
      expect(
        [...html.matchAll(/<span role="img" aria-label="[^"]*"/g)].map(
          (m) => m[0],
        ),
      ).toEqual([`<span role="img" aria-label="${esc(pack.laptop.alt)}"`]);
    },
  );

  it.each(STILL_PACKS.map((p) => [p.id, p] as const))(
    "%s: mounts the player for its own phase, never the dusk one",
    async (_id, pack) => {
      const data = { features, heroPack: pack.id };
      const { html, loaderData } = await ssr("/", data, pages);
      const h = await hydrate("/", data, pages, html, loaderData);
      expect(h.errors).toEqual([]);
      expect(HeroMount).toHaveBeenCalled();
      for (const [props] of HeroMount.mock.calls)
        expect(props.motion).toBe(pack.serves.time);
      expect(pack.serves.time).not.toBe("dusk");
      h.cleanup();
    },
  );

  it.each(STILL_PACKS.map((p) => [p.id, p] as const))(
    "%s: otherwise byte-identical to the saved dusk snapshot (only the still dir and alt differ)",
    async (_id, pack) => {
      const t = pack.serves.time;
      for (const url of ["/", "/work"] as const) {
        const { html } = await ssr(url, { features, heroPack: pack.id }, pages);
        const swapped = baseline[url]
          .split("/scene/home-office.desk.coding.dusk.clear/")
          .join(`/scene/home-office.desk.coding.${t}.clear/`)
          .replace(
            `aria-label="${esc(FALLBACK_HERO_PACK.laptop.alt)}"`,
            `aria-label="${esc(pack.laptop.alt)}"`,
          );
        expect(html).toBe(
          url === "/work"
            ? swapped.replace(
                'loading="lazy" fetchpriority="auto"',
                'loading="eager" fetchpriority="high"',
              )
            : swapped,
        );
      }
    },
  );

  it("the dusk pack still mounts the player, in the same registry", async () => {
    const data = { features, heroPack: "desk-coding-dusk-clear" };
    const { html, loaderData } = await ssr("/", data, pages);
    expect(html).toBe(baseline["/"]);
    const h = await hydrate("/", data, pages, html, loaderData);
    expect(HeroMount).toHaveBeenCalled();
    for (const [props] of HeroMount.mock.calls)
      expect(props.motion).toBe("dusk");
    h.cleanup();
  });

  it("deep links zoom into the same still the pack paints", async () => {
    const { html } = await ssr(
      "/work",
      { features, heroPack: MORNING.id },
      pages,
    );
    expect(html).toContain(MORNING.laptop.srcSet[1].src);
    expect(html).toContain('class="scene scene--zoomed"');
  });
});
