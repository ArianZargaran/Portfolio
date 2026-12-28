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
const OBJECTS = ["notebook", "lego", "laptop", "bookshelf", "queen-poster", "phone", "headphones"];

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
      "hh_nb-seq",
      "hh_nb-hint",
      "hh_nb-glow",
      "hh_lap",
      "hh_lap-lift",
      "hh_shelf",
      "hh_shelf-shim",
      "hh_xw-cub",
      "hh_xw",
      "hh_xw-hull",
      "hh_xw-fx",
      "hh_xw-eng",
      "hh_xw-plume",
      "hh_queen",
      "hh_queen-glints",
      "hh_queen-sheen",
      "hh_phone",
      "hh_phone-glints",
      "hh_phone-sheen",
      "hh_hp",
      "hh_hp-glints",
      "hh_hp-sheen",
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

  it("only sets the art images on hover/focus or after the first notebook interaction (nothing fetched at load)", () => {
    const urls = [...css.matchAll(/url\("(\/hotspots\/[^"]+)"\)/g)];
    expect(urls.length).toBeGreaterThanOrEqual(16);
    for (const m of urls) {
      const sel = selectorOf(m.index!);
      const hover =
        sel.includes(":has(") && sel.includes(":is(:hover, :focus-visible)");
      // notebook v3: sheets load once data-nb-ready is set (first hover,
      // focus or click); the open mask only once the spread is open.
      const nb = sel.includes("[data-nb-ready]") || sel.includes('[data-nb="open"]');
      expect(m[1] + " | " + sel + " | " + String(hover || nb)).toContain(
        "true",
      );
    }
  });

  it("has a notebook frame sheet for every phase, loaded only when ready", () => {
    for (const ph of PHASES) {
      expect(css).toContain(
        '.hh[data-nb-ready][data-phase="' + ph + '"] .hh_nb-seq',
      );
      expect(css).toContain('url("/hotspots/notebook-' + ph + '-seq.webp")');
    }
    expect(css).not.toContain("-half.webp");
  });

  it("animates only when motion is allowed and the hero is not frozen", () => {
    const i = css.indexOf(
      "@media (prefers-reduced-motion: no-preference) { .hh > div,",
    );
    expect(i).toBeGreaterThan(0);
    const motion = css.slice(i);
    for (const anim of [
      "hh-nb-seq",
      "hh-nb-glow",
      "hh-nb-sheen",
      "hh-sheen",
      "hh-shim",
      "hh-eng",
      "hh-xw-sheen",
      "hh-xw-fx",
      "hh-xw-plume",
      "hh-queen-sweep",
      "hh-phone-sweep",
      "hh-phone-glints",
      "hh-hp-sweep",
      "hh-hp-glints",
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

  it("reduced motion / frozen still show the open spread as one still frame", () => {
    expect(css).toMatch(
      /\.hh\[data-nb="opening"\] \.hh_nb-seq,\s*\.hh\[data-nb="open"\] \.hh_nb-seq,\s*\.hh\[data-nb="closing"\] \.hh_nb-seq \{\s*opacity: 1;/,
    );
    // default sheet position is the last (open) frame
    expect(css).toMatch(/\.hh_nb-seq \{\s*background-size: 1300% 100%;\s*background-position: 100% 0;/);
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

  it("notebook v3: frames step opaque, with no opacity transition, and close in reverse", () => {
    expect(css).toMatch(/\.hh_nb \{\s*transition: none;/);
    expect(css).toContain(
      'animation: hh-nb-seq 520ms steps(13, jump-none) both;',
    );
    expect(css).toContain(
      'animation: hh-nb-seq 520ms steps(13, jump-none) reverse both;',
    );
  });

  it("notebook v3: hover while closed never opens it", () => {
    expect(css).not.toMatch(
      /notebook"\]:is\(:hover, :focus-visible\)\s*\)\s*\.hh_nb-(seq|open|half)/,
    );
    expect(css).toContain('mask: url("/hotspots/notebook-closed-mask.webp")');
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

  it("xwing v3: desktop Case studies label sits just above the ship, laptop only", () => {
    expect(css).toContain(
      '@media (min-width: 1025px) { .scene_hits--laptop .scene_hit[data-object="lego"] .scene_hit-label { left: 53.2%; bottom: 66.6%; transform: translate(-50%, 0); pointer-events: none; } }',
    );
  });

  it("xwing v4: cubicle wash is a painted layer loaded only on lego hover/focus", () => {
    expect(css).toContain('url("/hotspots/xwing-cubicle.webp")');
    expect(css).toContain(".hh_xw-cub");
    expect(css).toContain('data-object="lego"');
  });

  it("phone v2: clips shimmer to inset screen mask and yields while S5 phone-check plays", () => {
    expect(css).toContain('mask: url("/hotspots/phone-mask.webp")');
    expect(css).toContain(".hh_phone-sheen");
    expect(css).toContain('.hero[data-shown^="s5."]');
  });

  it("phone v3: S5 phone-check stops the phone animations and hides all three phone layers", () => {
    const at = css.indexOf(':has(.hero[data-shown^="s5."])');
    expect(at).toBeGreaterThan(0);
    const open = css.indexOf("{", at);
    const sel = css.slice(css.lastIndexOf("}", at) + 1, open);
    const body = css.slice(open + 1, css.indexOf("}", open));
    // covers hover and keyboard focus, and targets screen, glints and sheen
    expect(sel).toContain(
      '.scene_hit[data-object="phone"]:is(:hover, :focus-visible)',
    );
    for (const cls of [".hh_phone,", ".hh_phone-glints,", ".hh_phone-sheen)"]) {
      expect(sel).toContain(cls);
    }
    // the glints keyframes animate opacity, so the animation must be stopped
    expect(css).toMatch(/@keyframes hh-phone-glints \{[^}]*\{[^}]*opacity:/);
    expect(body).toContain("animation: none;");
    expect(body).toContain("opacity: 0;");
    // the rule sits outside the motion media block and outranks the hover
    // animation rules (one more :has() and the .hh[data-phase] attribute)
    const motionAt = css.indexOf(
      "@media (prefers-reduced-motion: no-preference) { .hh > div,",
    );
    expect(at).toBeLessThan(motionAt);
    expect((sel.match(/:has\(/g) ?? []).length).toBe(2);
    expect(sel).toContain(".hh[data-phase]");
  });

  it("headphones v2: clips shimmer to inset silhouette mask and yields whenever any hero action clip plays", () => {
    expect(css).toContain('mask: url("/hotspots/headphones-mask.webp")');
    expect(css).toContain(".hh_hp-sheen");
    const at = css.indexOf(':has(.hero:not([data-shown="base"]))');
    expect(at).toBeGreaterThan(0);
    const open = css.indexOf("{", at);
    const sel = css.slice(css.lastIndexOf("}", at) + 1, open);
    const body = css.slice(open + 1, css.indexOf("}", open));
    expect(sel).toContain(
      '.scene_hit[data-object="headphones"]:is(:hover, :focus-visible)',
    );
    for (const cls of [".hh_hp,", ".hh_hp-glints,", ".hh_hp-sheen)"]) {
      expect(sel).toContain(cls);
    }
    expect(css).toMatch(/@keyframes hh-hp-glints \{[^}]*\{[^}]*opacity:/);
    expect(body).toContain("animation: none;");
    expect(body).toContain("transition: none;");
    expect(body).toContain("opacity: 0;");
    const motionAt = css.indexOf(
      "@media (prefers-reduced-motion: no-preference) { .hh > div,",
    );
    expect(at).toBeLessThan(motionAt);
    expect((sel.match(/:has\(/g) ?? []).length).toBe(2);
    expect(sel).toContain(".hh[data-phase]");
  });

  it("xwing v2: clips hull highlight & sheen to silhouette mask and drops the old bay-frame glow", () => {
    expect(css).toContain('mask: url("/hotspots/xwing-mask.webp")');
    expect(css).toContain(".hh_xw-hull");
    expect(css).toContain(".hh_xw-plume");
    expect(css).toContain(".hh_xw-fx");
    expect(css).not.toContain("xwing-glow.webp");
    expect(existsSync(resolve(publicDir, "xwing-glow.webp"))).toBe(false);
  });
});

describe("HotspotHover assets", () => {
  const files = existsSync(publicDir) ? readdirSync(publicDir).sort() : [];
  const expected = [
    ...PHASES.map((p) => "notebook-" + p + "-seq.webp"),
    "notebook-closed-mask.webp",
    "laptop-screen-mask.webp",
    "notebook-open-mask.webp",
    "laptop-rim.webp",
    "bookshelf-cubbies.webp",
    "bookshelf-glints.webp",
    "xwing-cubicle.webp",
    "xwing-mask.webp",
    "xwing-engines.webp",
    "xwing-plume.webp",
    "xwing-fx.webp",
    "queen-poster.webp",
    "queen-glints.webp",
    "queen-mask.webp",
    "phone-screen.webp",
    "phone-glints.webp",
    "phone-mask.webp",
    "headphones-glow.webp",
    "headphones-glints.webp",
    "headphones-mask.webp",
  ].sort();
  const size = (f: string) => statSync(resolve(publicDir, f)).size;

  it("ships exactly the expected files, all referenced by the CSS", () => {
    expect(files).toEqual(expected);
    for (const f of files) expect(css).toContain("/hotspots/" + f);
  });

  it("keeps the art tiny: <= 40 kB per file, <= 280 kB total", () => {
    let total = 0;
    for (const f of files) {
      total += size(f);
      expect(size(f)).toBeLessThanOrEqual(40_000);
    }
    expect(total).toBeLessThanOrEqual(280_000);
  });

  it("uses the painted crop sizes and keeps alpha where the blend needs it", () => {
    const dims: Record<string, [number, number]> = {
      "notebook-dusk-seq.webp": [2912, 130],
      "laptop-screen-mask.webp": [186, 134],
      "bookshelf-cubbies.webp": [167, 170],
      "xwing-cubicle.webp": [352, 224],
      "xwing-mask.webp": [336, 202],
      "xwing-engines.webp": [336, 202],
      "xwing-plume.webp": [336, 202],
      "xwing-fx.webp": [336, 202],
      "queen-poster.webp": [144, 348],
      "queen-glints.webp": [144, 348],
      "queen-mask.webp": [144, 348],
      "phone-screen.webp": [76, 114],
      "phone-glints.webp": [76, 114],
      "phone-mask.webp": [76, 114],
      "headphones-glow.webp": [128, 128],
      "headphones-glints.webp": [128, 128],
      "headphones-mask.webp": [128, 128],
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
        size("notebook-" + ph + "-seq.webp") +
          size("notebook-closed-mask.webp") +
          size("notebook-open-mask.webp"),
      ).toBeLessThan(60_000);
    }
    expect(
      size("laptop-rim.webp") + size("laptop-screen-mask.webp"),
    ).toBeLessThan(60_000);
    expect(
      size("bookshelf-cubbies.webp") + size("bookshelf-glints.webp"),
    ).toBeLessThan(60_000);
    expect(
      size("xwing-cubicle.webp") +
        size("xwing-mask.webp") +
        size("xwing-engines.webp") +
        size("xwing-plume.webp") +
        size("xwing-fx.webp"),
    ).toBeLessThan(60_000);
    expect(
      size("phone-screen.webp") +
        size("phone-glints.webp") +
        size("phone-mask.webp"),
    ).toBeLessThan(60_000);
    expect(
      size("headphones-glow.webp") +
        size("headphones-glints.webp") +
        size("headphones-mask.webp"),
    ).toBeLessThan(60_000);
  });
});
