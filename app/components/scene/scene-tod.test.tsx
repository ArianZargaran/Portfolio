import { DEFAULT_FEATURES } from "~/features";
import { FALLBACK_HERO_PACK } from "~/scene/hero-packs";

import { hydrate, ssr } from "../../../test/ssr-harness";

import { SceneShell } from "./scene-shell";

/* Time of day (t1046s5717 + interim V12 tablet/mobile, Dec 29 2026):
   whenever the hero shows the dusk pack (the server picked dusk, sent no or
   an unknown pack id, or the error boundary has no root data), all cases
   render identical SSR HTML using the V12 still (no v3.2 collages) and
   hydrate without a mismatch. */

const pages = [
  { path: "/", element: <SceneShell motion /> },
  { path: "/work", element: <SceneShell focus="laptop" decorative /> },
];
const features = DEFAULT_FEATURES;
const ROOT_DATA = {
  "no heroPack key (dusk-only registry)": { features },
  "server picked dusk": { features, heroPack: FALLBACK_HERO_PACK.id },
  "unknown pack id": { features, heroPack: "desk-coding-morning-clear" },
  "error boundary (no root data)": undefined,
};

describe("hero SSR markup is consistent across dusk fallback cases", () => {
  for (const url of ["/", "/work"] as const) {
    it(`all dusk fallback cases render identical HTML for ${url}`, async () => {
      const canonical = (
        await ssr(url, { features, heroPack: FALLBACK_HERO_PACK.id }, pages)
      ).html;
      for (const [, data] of Object.entries(ROOT_DATA)) {
        const { html } = await ssr(url, data, pages);
        expect(html).toBe(canonical);
      }
      expect(canonical).toContain(
        'srcSet="/scene/home-office.desk.coding.dusk.clear/laptop-960.webp 960w, /scene/home-office.desk.coding.dusk.clear/laptop-1440.webp 1440w"',
      );
      expect(canonical).not.toContain("v3.2/tablet-820.webp");
      expect(canonical).not.toContain("v3.2/mobile-390.webp");
      expect(canonical).not.toContain("v3.2/mobile-780.webp");
      expect(canonical.includes('aria-label="Pages"')).toBe(url === "/");
    });
  }
});

describe("hydration of the server HTML", () => {
  afterEach(() => vi.restoreAllMocks());

  for (const [name, data] of Object.entries(ROOT_DATA))
    it(`${name}: no hydration error, DOM stays the server's`, async () => {
      const consoleError = vi.spyOn(console, "error");
      const { html, loaderData } = await ssr("/", data, pages);
      const h = await hydrate("/", data, pages, html, loaderData);
      expect(h.errors).toEqual([]);
      expect(
        consoleError.mock.calls.filter((c) =>
          /hydrat|did not match|server rendered/i.test(String(c[0])),
        ),
      ).toEqual([]);
      const img = h.container.querySelector(".scene-still_img")!;
      expect(img).toHaveAttribute(
        "srcset",
        "/scene/home-office.desk.coding.dusk.clear/laptop-960.webp 960w, /scene/home-office.desk.coding.dusk.clear/laptop-1440.webp 1440w",
      );
      h.cleanup();
    });

  it("the harness does catch a mismatch (control)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const server = [{ path: "/", element: <p>server</p> }];
    const client = [{ path: "/", element: <p>client</p> }];
    const { html, loaderData } = await ssr("/", { features }, server);
    const h = await hydrate("/", { features }, client, html, loaderData);
    expect(h.errors.length).toBeGreaterThan(0);
    h.cleanup();
  });
});
