import { readFileSync } from "node:fs";
import path from "node:path";

import { ACTIONS, rectOf } from "./actions";
import { heroLayer } from "./hero-reactions";
import { HERO_RECT, heroLayerStyle, heroRectKey } from "./media";

/* Per-crop layers (the shipped, locked S5 phone check v45 needs a wider
   crop than HERO_RECT): one layer per distinct crop, each with its own box
   and feather mask; the clips baked at HERO_RECT stay in its layer, with
   the loop, as before. */

const WIDE = { x: 144, y: 272, w: 640, h: 448 };

const rootWithDefaultLayer = () => {
  const root = document.createElement("div");
  const layer = document.createElement("div");
  layer.className = "hero_layer";
  layer.dataset.rect = heroRectKey(HERO_RECT);
  root.appendChild(layer);
  return { root, layer };
};

describe("heroLayer (the layer a clip plays in)", () => {
  it("hands every clip of the installed crop the player's own layer", () => {
    const { root, layer } = rootWithDefaultLayer();
    for (const a of Object.values(ACTIONS).filter((x) => x.family !== "s5")) {
      expect(rectOf(a)).toEqual(HERO_RECT);
      expect(heroLayer(root, rectOf(a))).toBe(layer);
    }
    expect(root.querySelectorAll(".hero_layer")).toHaveLength(1);
  });

  it("puts every S5 phone check clip (x144 y272 640x448, hero-rects.json) in its own wider layer, over the loop's", () => {
    const { root, layer } = rootWithDefaultLayer();
    const s5 = Object.values(ACTIONS).filter((x) => x.family === "s5");
    expect(s5).toHaveLength(6);
    const wide = heroLayer(root, rectOf(s5[0]!));
    for (const a of s5) {
      expect(rectOf(a)).toEqual({ x: 144, y: 272, w: 640, h: 448 });
      expect(heroLayer(root, rectOf(a))).toBe(wide);
    }
    expect(wide).not.toBe(layer);
    expect(wide.dataset.rect).toBe("144,272,640,448");
    expect(root.children).toHaveLength(2);
    expect(root.children[1]).toBe(wide);
  });

  it("creates one layer per distinct wider crop, after the default one, with its own box and feather", () => {
    const { root, layer } = rootWithDefaultLayer();
    const wide = heroLayer(root, WIDE);
    expect(wide).not.toBe(layer);
    expect(heroLayer(root, WIDE)).toBe(wide); // idempotent
    expect(root.children).toHaveLength(2);
    expect(root.children[1]).toBe(wide); // paints over the loop's layer
    expect(wide.dataset.rect).toBe("144,272,640,448");
    const want = heroLayerStyle(WIDE);
    for (const [k, v] of Object.entries(want))
      expect(wide.style.getPropertyValue(k)).toBe(v);
    expect(wide.style.getPropertyValue("left")).toBe("10.0000%");
    expect(wide.style.getPropertyValue("width")).toBe("44.4444%");
    expect(wide.style.getPropertyValue("--hero-feather-x")).toBe("1.875%");
    // A clip with the other crop is not pulled into the wide layer.
    expect(heroLayer(root, HERO_RECT)).toBe(layer);
  });

  it("builds the default layer too when the root has none (a bare root)", () => {
    const root = document.createElement("div");
    const l = heroLayer(root, HERO_RECT);
    expect(l.className).toBe("hero_layer");
    expect(l.style.getPropertyValue("left")).toBe("12.2222%");
  });
});

describe("scene.css: box, mask and clip", () => {
  const css = readFileSync(
    path.resolve(__dirname, "../../stylesheets/scene.css"),
    "utf8",
  );
  const rule = (sel: string) => {
    const m = css.match(
      new RegExp(`(^|\\n)${sel.replace(/[.[\]"=]/g, "\\$&")} \\{([^}]*)\\}`),
    );
    return m ? m[2] : "";
  };

  it("the root covers the composition and carries no mask or box of its own", () => {
    const r = rule(".hero");
    expect(r).toContain("inset: 0");
    expect(r).not.toContain("mask");
    expect(r).not.toContain("left:");
  });

  it("the feather mask lives on the layer, with the same gradients as before", () => {
    const r = rule(".hero_layer");
    expect(r).toContain("position: absolute");
    expect(r).toContain("mask-image: linear-gradient(");
    expect(r).toContain("var(--hero-feather-x)");
    expect(r).toContain("var(--hero-feather-y)");
    expect(r).toContain("mask-composite: intersect");
    expect(r).toContain("-webkit-mask-composite: source-in");
  });

  it("a clip still fills its layer exactly (a layer holds one crop, so nothing stretches)", () => {
    const r = rule(".hero_clip");
    expect(r).toContain("inset: 0");
    expect(r).toContain("width: 100%");
    expect(r).toContain("height: 100%");
    expect(r).toContain("object-fit: fill");
  });
});
