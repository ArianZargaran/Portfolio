import { DEFAULT_FEATURES } from "~/features";
import { FALLBACK_HERO_PACK } from "~/scene/hero-packs";

import { hydrate, ssr } from "../../../test/ssr-harness";

import historical from "./__fixtures__/scene-ssr.f957824.json";
import baseline from "./__fixtures__/scene-ssr.interim.json";
import { SceneShell } from "./scene-shell";

/* Time of day (t1046s5717): whenever the hero shows the dusk pack (the
   server picked dusk, sent no or an unknown pack id, or the error boundary
   has no root data), it renders EXACTLY the saved markup and hydrates
   without a mismatch. The six other packs are in scene-tod-pack.test.tsx.
   The baseline was recorded at 40c0ef3, after the interim tablet/mobile
   view replaced the v3.2 collages (home with motion, /work deep link).
   The older f957824 snapshot still guards the desktop parts below. */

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

describe("hero SSR markup is unchanged vs the saved interim-view snapshot", () => {
  for (const [name, data] of Object.entries(ROOT_DATA))
    for (const url of ["/", "/work"] as const)
      it(`${name}: ${url}`, async () => {
        const { html } = await ssr(url, data, pages);
        // Content pages now load their above-the-fold scene image eagerly.
        // The home snapshot remains byte-for-byte unchanged.
        const expected =
          url === "/work"
            ? baseline[url].replace(
                'loading="lazy" fetchpriority="auto"',
                'loading="eager" fetchpriority="high"',
              )
            : baseline[url];
        expect(html).toBe(expected);
      });

  it("the baseline is the real hero (dusk V12 still + interim 7-page list)", () => {
    expect(baseline["/"]).toContain(
      'srcSet="/scene/home-office.desk.coding.dusk.clear/laptop-960.webp 960w, /scene/home-office.desk.coding.dusk.clear/laptop-1440.webp 1440w"',
    );
    expect(baseline["/"]).toContain(
      '<nav class="scene_mobile-nav" aria-label="Pages">',
    );
    expect(baseline["/"]).not.toContain("<source");
    expect(baseline["/work"]).not.toContain("<source");
    expect(baseline["/work"]).not.toContain("scene_mobile-nav");
  });

  it.each(["/", "/work"] as const)(
    "%s: desktop still, text alternative and hotspots are unchanged since f957824",
    (url) => {
      const parts = (html: string) => {
        const begin = html.indexOf(
          '<nav class="scene_hits scene_hits--laptop"',
        );
        const end = html.indexOf("</nav>", begin);
        return {
          img: /<img class="scene-still_img"[^>]*>/.exec(html)?.[0],
          alt: /<span role="img" aria-label="[^"]*" class="scene-still_alt scene-still_alt--laptop"[^>]*>/.exec(
            html,
          )?.[0],
          hotspots: begin < 0 ? null : html.slice(begin, end + 6),
        };
      };
      const before = parts(historical[url]);
      expect(before.img).toBeDefined();
      expect(before.hotspots).not.toBeNull();
      expect(parts(baseline[url])).toEqual(before);
    },
  );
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
