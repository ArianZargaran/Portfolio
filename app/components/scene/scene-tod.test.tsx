import { DEFAULT_FEATURES } from "~/features";
import { FALLBACK_HERO_PACK } from "~/scene/hero-packs";

import { hydrate, ssr } from "../../../test/ssr-harness";

import baseline from "./__fixtures__/scene-ssr.f957824.json";
import { SceneShell } from "./scene-shell";

/* Time of day (t1046s5717): whenever the hero shows the dusk pack (the
   server picked dusk, sent no or an unknown pack id, or the error boundary
   has no root data), it renders EXACTLY the f957824 markup and hydrates
   without a mismatch. The six still-only packs are in
   scene-tod-pack.test.tsx. The baseline is renderToString of f957824's
   SceneShell through the same harness (home with motion, /work deep link). */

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

describe("hero SSR markup is unchanged vs f957824", () => {
  for (const [name, data] of Object.entries(ROOT_DATA))
    for (const url of ["/", "/work"] as const)
      it(`${name}: ${url}`, async () => {
        const { html } = await ssr(url, data, pages);
        expect(html).toBe(baseline[url]);
      });

  it("the baseline is the real hero (dusk V12 laptop still + v3.2 collages)", () => {
    expect(baseline["/"]).toContain(
      'srcSet="/scene/home-office.desk.coding.dusk.clear/laptop-960.webp 960w, /scene/home-office.desk.coding.dusk.clear/laptop-1440.webp 1440w"',
    );
    expect(baseline["/"]).toContain(
      "/scene/home-office.desk.coding.dusk.clear.v3.2/tablet-820.webp 820w",
    );
    expect(baseline["/"]).toContain(
      "/scene/home-office.desk.coding.dusk.clear.v3.2/mobile-390.webp 390w",
    );
  });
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
