/* Review N6 (feat/hero-tod): the F5 "Pause animations" control
   (FEATURE_HERO_PAUSE_LINK) only shows when the hero pack has motion. All
   seven packs have motion now (the six desk packs play their v4 clips); a
   pack without motion (a synthetic still-only one) has nothing to pause. */
import { DEFAULT_FEATURES } from "~/features";
import { FALLBACK_HERO_PACK, HERO_PACKS } from "~/scene/hero-packs";

import { hydrate, ssr } from "../../test/ssr-harness";

import IndexPage from "./_index";

vi.mock("~/components/scene/hero-mount", () => ({ HeroMount: () => null }));

const pages = [{ path: "/", element: <IndexPage /> }];
const on = { ...DEFAULT_FEATURES, heroPauseLink: true };
const PAUSE =
  /<button[^>]*class="scene_pause-link"[^>]*>Pause animations<\/button>/;

describe("Pause animations control (review N6)", () => {
  it("dusk pack (motion) + flag on: shown, and hydrates", async () => {
    const data = { features: on, heroPack: FALLBACK_HERO_PACK.id };
    const { html, loaderData } = await ssr("/", data, pages);
    expect(html).toMatch(PAUSE);
    const h = await hydrate("/", data, pages, html, loaderData);
    expect(h.errors).toEqual([]);
    expect(h.container.querySelector(".scene_pause-link")).not.toBeNull();
    h.cleanup();
  });

  it("no heroPack (dusk-only registry) + flag on: shown", async () => {
    const { html } = await ssr("/", { features: on }, pages);
    expect(html).toMatch(PAUSE);
  });

  it.each(HERO_PACKS.slice(1).map((p) => [p.id] as const))(
    "%s (its phase's motion) + flag on: shown, and hydrates",
    async (id) => {
      const data = { features: on, heroPack: id };
      const { html, loaderData } = await ssr("/", data, pages);
      expect(html).toMatch(PAUSE);
      const h = await hydrate("/", data, pages, html, loaderData);
      expect(h.errors).toEqual([]);
      expect(h.container.querySelector(".scene_pause-link")).not.toBeNull();
      h.cleanup();
    },
  );

  it("flag off: hidden for every pack", async () => {
    for (const p of HERO_PACKS) {
      const { html } = await ssr(
        "/",
        { features: DEFAULT_FEATURES, heroPack: p.id },
        pages,
      );
      expect(html).not.toContain("Pause animations");
    }
  });
});
