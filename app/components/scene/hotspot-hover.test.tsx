/* eslint-disable testing-library/no-container, testing-library/no-node-access --
   the hover layers are aria-hidden decoration with no roles, so they are
   checked by class on the DOM directly. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

import { render } from "@testing-library/react";

import { TIMES } from "~/scene/vocab";

import { HotspotHover, HotspotHoverLayers } from "./hotspot-hover";

const root = resolve(__dirname, "../../..");
const css = readFileSync(
  resolve(root, "app/stylesheets/scene.css"),
  "utf8",
).replace(/\s+/g, " ");
const shell = readFileSync(
  resolve(root, "app/components/scene/scene-shell.tsx"),
  "utf8",
);
const publicDir = resolve(root, "public/hotspots");
const PHASES = [
  "dawn",
  "morning",
  "noon",
  "afternoon",
  "golden-hour",
  "dusk",
  "night",
];
const OBJECTS = ["notebook", "lego", "laptop", "bookshelf"];

/** WebP header: width, height and whether the file carries alpha. */
function webpInfo(file: string) {
  const b = readFileSync(file);
  const chunk = b.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    return {
      width: 1 + b.readUIntLE(24, 3),
      height: 1 + b.readUIntLE(27, 3),
      alpha: (b[20] & 0x10) !== 0,
    };
  }
  if (chunk === "VP8L") {
    const bits = b.readUInt32LE(21);
    return {
      width: 1 + (bits & 0x3fff),
      height: 1 + ((bits >> 14) & 0x3fff),
      alpha: ((bits >> 28) & 1) === 1,
    };
  }
  return { width: 0, height: 0, alpha: false };
}

/** The selector text of the rule whose declaration contains index i. */
function selectorOf(i: number) {
  const open = css.lastIndexOf("{", i);
  const prev = Math.max(
    css.lastIndexOf("}", open),
    css.lastIndexOf("{", open - 1),
  );
  return css.slice(prev + 1, open);
}

describe("HotspotHover markup", () => {
  it("is decoration only: aria-hidden, no focusable or interactive content", () => {
    render(<HotspotHoverLayers phase="dusk" />);
    const hh = document.querySelector(".hh")!;
    expect(hh).toHaveAttribute("aria-hidden", "true");
    expect(hh.querySelectorAll("a, button, input, [tabindex]")).toHaveLength(0);
    expect(hh.children.length).toBeGreaterThan(0);
    expect(hh).toHaveAttribute("data-phase", "dusk");
  });

  it("renders the layers for all four hotspots", () => {
    render(<HotspotHoverLayers phase="noon" />);
    for (const cls of [
      "hh_nb-half",
      "hh_nb-open",
      "hh_nb-glow",
      "hh_lap",
      "hh_lap-lift",
      "hh_shelf",
      "hh_shelf-shim",
      "hh_xw",
      "hh_xw-eng",
    ]) {
      expect(document.querySelector("." + cls)).not.toBeNull();
    }
  });

  it("carries every time-of-day phase", () => {
    expect([...TIMES].sort()).toEqual([...PHASES].sort());
    for (const ph of PHASES) {
      const { unmount } = render(<HotspotHoverLayers phase={ph} />);
      expect(document.querySelector(".hh")).toHaveAttribute("data-phase", ph);
      unmount();
    }
  });

  it("mounts on the client only, so the server HTML stays the pinned baseline", () => {
    const { container } = render(<HotspotHover phase="dusk" />);
    // testing-library flushes effects, so after render the layers exist
    expect(container.querySelector(".hh")).not.toBeNull();
    const src = readFileSync(
      resolve(root, "app/components/scene/hotspot-hover.tsx"),
      "utf8",
    );
    expect(src).toContain("useState(false)");
    expect(src).toContain("useEffect(() => setMounted(true), [])");
  });

  it("is mounted by the scene shell with the pack's phase, not on zoomed deep links", () => {
    expect(shell).toContain(
      "{!focused ? <HotspotHover phase={pack.serves.time} /> : null}",
    );
    // before the hit-area navs, so the links stay on top
    expect(shell.indexOf("<HotspotHover")).toBeLessThan(shell.indexOf("<nav"));
  });
});

describe("HotspotHover CSS", () => {
  it("never takes pointer events, so the links stay clickable", () => {
    const i = css.indexOf(".hh {");
    expect(css.slice(i, css.indexOf("}", i))).toContain(
      "pointer-events: none;",
    );
  });

  it.each(OBJECTS)("activates %s on pointer hover and keyboard focus", (o) => {
    expect(css).toContain(
      '.scene_hits--laptop .scene_hit[data-object="' +
        o +
        '"]:is(:hover, :focus-visible)',
    );
  });

  it("only sets the art images inside hover/focus :has() rules (nothing fetched at load)", () => {
    const urls = [...css.matchAll(/url\("(\/hotspots\/[^"]+)"\)/g)];
    expect(urls.length).toBeGreaterThanOrEqual(20);
    for (const m of urls) {
      const sel = selectorOf(m.index!);
      expect(m[1] + " | " + sel).toContain(":has(");
      expect(m[1] + " | " + sel).toContain(":is(:hover, :focus-visible)");
    }
  });

  it("has notebook art for every phase", () => {
    for (const ph of PHASES) {
      for (const st of ["half", "open"]) {
        expect(css).toContain('.hh[data-phase="' + ph + '"]');
        expect(css).toContain(
          'url("/hotspots/notebook-' + ph + "-" + st + '.webp")',
        );
      }
    }
  });

  it("animates only when motion is allowed and the hero is not frozen", () => {
    const i = css.indexOf(
      "@media (prefers-reduced-motion: no-preference) { .hh > div,",
    );
    expect(i).toBeGreaterThan(0);
    const motion = css.slice(i);
    for (const anim of [
      "hh-nb-half",
      "hh-nb-open",
      "hh-nb-glow",
      "hh-nb-sheen",
      "hh-sheen",
      "hh-shim",
      "hh-eng",
    ]) {
      const at = motion.indexOf("animation: " + anim);
      expect(at).toBeGreaterThan(0);
      const sel = motion.slice(motion.lastIndexOf(".scene_frame", at), at);
      expect(sel).toContain(":not([data-frozen])");
    }
    // no animation of these layers outside that media block
    const before = css.slice(css.indexOf(".hh {"), i);
    expect(before).not.toMatch(/animation: hh-/);
  });

  it("reduced motion / frozen still show the hover end state (open notebook)", () => {
    expect(css).toMatch(
      /scene_hit\[data-object="notebook"\]:is\(:hover, :focus-visible\)\s*\)\s*\.hh_nb-open \{\s*opacity: 1;/,
    );
  });

  it("drops the generic yellow hover box for the four objects on laptop only", () => {
    expect(css).toContain(
      '@media (min-width: 1025px) { .scene_hits--laptop .scene_hit[data-object="notebook"]',
    );
  });

  it("is hidden on the tablet and mobile compositions", () => {
    expect(css).toMatch(
      /@media \(max-width: 1024px\) \{\s*\.hh \{\s*display: none;/,
    );
  });

  it("notebook v2: warm highlight is clipped to the open-spread mask", () => {
    expect(css).toContain('mask: url("/hotspots/notebook-open-mask.webp")');
    expect(css).toContain(".hh_nb-glow");
  });

  it("notebook v2: page frames swap opaque, with no opacity transition", () => {
    expect(css).toMatch(/\.hh_nb \{\s*transition: none;/);
    expect(css).toContain("12.01%");
    expect(css).toContain("48.01%");
  });

  it("clips the laptop art to the screen mask", () => {
    expect(css).toContain('mask: url("/hotspots/laptop-screen-mask.webp")');
  });

  it("laptop v3: no fake code-line overlay or painted cursor over the video", () => {
    render(<HotspotHoverLayers phase="dusk" />);
    expect(document.querySelector(".hh_lap-lines")).toBeNull();
    for (const gone of [
      "hh_lap-lines",
      "hh-lines",
      "hh-cursor",
      "laptop-lines.webp",
    ]) {
      expect(css).not.toContain(gone);
    }
    expect(existsSync(resolve(publicDir, "laptop-lines.webp"))).toBe(false);
  });

  it("laptop v3: glass sheen leans ~11deg, matching the screen side edges", () => {
    const skews = [...css.matchAll(/skewX\((-?[\d.]+)deg\)/g)].map((m) => m[1]);
    expect(skews.length).toBeGreaterThan(0);
    expect(new Set(skews)).toEqual(new Set(["-11"]));
  });
});

describe("HotspotHover assets", () => {
  const files = existsSync(publicDir) ? readdirSync(publicDir).sort() : [];
  const expected = [
    ...PHASES.flatMap((p) => [
      "notebook-" + p + "-half.webp",
      "notebook-" + p + "-open.webp",
    ]),
    "laptop-screen-mask.webp",
    "notebook-open-mask.webp",
    "laptop-rim.webp",
    "bookshelf-glow.webp",
    "bookshelf-shimmer.webp",
    "xwing-glow.webp",
    "xwing-engines.webp",
  ].sort();
  const size = (f: string) => statSync(resolve(publicDir, f)).size;

  it("ships exactly the expected files, all referenced by the CSS", () => {
    expect(files).toEqual(expected);
    for (const f of files) expect(css).toContain("/hotspots/" + f);
  });

  it("keeps the art tiny: <= 40 kB per file, <= 160 kB total", () => {
    let total = 0;
    for (const f of files) {
      total += size(f);
      expect(size(f)).toBeLessThanOrEqual(40_000);
    }
    expect(total).toBeLessThanOrEqual(160_000);
  });

  it("uses the painted crop sizes and keeps alpha where the blend needs it", () => {
    const dims: Record<string, [number, number]> = {
      "notebook-dusk-open.webp": [224, 130],
      "laptop-screen-mask.webp": [186, 134],
      "bookshelf-glow.webp": [524, 676],
      "xwing-glow.webp": [336, 202],
    };
    for (const [f, [w, h]] of Object.entries(dims)) {
      const info = webpInfo(resolve(publicDir, f));
      expect([info.width, info.height]).toEqual([w, h]);
      expect(info.alpha).toBe(true);
    }
  });

  it("a single hover fetches only that object's art, well under 60 kB", () => {
    for (const ph of PHASES) {
      expect(
        size("notebook-" + ph + "-half.webp") +
          size("notebook-" + ph + "-open.webp"),
      ).toBeLessThan(60_000);
    }
    expect(
      size("laptop-rim.webp") + size("laptop-screen-mask.webp"),
    ).toBeLessThan(60_000);
    expect(
      size("bookshelf-glow.webp") + size("bookshelf-shimmer.webp"),
    ).toBeLessThan(60_000);
    expect(size("xwing-glow.webp") + size("xwing-engines.webp")).toBeLessThan(
      60_000,
    );
  });
});
