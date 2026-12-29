/**
 * The server-rendered still frame of the current scene.
 * Files live in public/scene/<sceneId>/.
 *
 * Desktop (laptop, >=1025px): the locked V12 room with the polished painted
 * character (LOCK_PAINTED_CHAR_STILL_POLISH_V5 + per-phase TOD stills).
 * Tablet and mobile (<=1024px): interim launch view (Ari, Dec 29, 2026) shows
 * the same approved V12 still in full, uncropped, above a visible list of all
 * 7 pages. Dedicated tablet/mobile compositions come after launch.
 */
export const SCENE_ID = "home-office.desk.coding.dusk.clear";
export const PLACEHOLDER_SCENE_ID = "home-office.desk.coding.dusk.clear.v3.2";

export type Breakpoint = "laptop" | "tablet" | "mobile";

export interface StillSource {
  breakpoint: Breakpoint;
  /** Media query that selects this composition (first match wins). */
  media: string;
  /** Canvas size in px (the coordinate space for hit areas). */
  width: number;
  height: number;
  srcSet: { src: string; width: number }[];
}

const dir = `/scene/${PLACEHOLDER_SCENE_ID}`;
const laptopDir = `/scene/${SCENE_ID}`;

export const STILL_SOURCES: StillSource[] = [
  {
    breakpoint: "mobile",
    media: "(max-width: 600px)",
    width: 390,
    height: 844,
    srcSet: [
      { src: `${dir}/mobile-390.webp`, width: 390 },
      { src: `${dir}/mobile-780.webp`, width: 780 },
    ],
  },
  {
    breakpoint: "tablet",
    media: "(min-width: 601px) and (max-width: 1024px)",
    width: 820,
    height: 1180,
    srcSet: [{ src: `${dir}/tablet-820.webp`, width: 820 }],
  },
  {
    breakpoint: "laptop",
    media: "(min-width: 1025px)",
    width: 1440,
    height: 900,
    srcSet: [
      { src: `${laptopDir}/laptop-960.webp`, width: 960 },
      { src: `${laptopDir}/laptop-1440.webp`, width: 1440 },
    ],
  },
];

/**
 * Text alternative of a V12 laptop still: the same room and character in
 * every phase; only the phase, the window and whether the bat-shaped wall
 * light is lit change (each checked against its painting).
 */
export const v12LaptopAlt = (when: string, view: string, bat = "a glowing") =>
  `Painted scene ${when}: in his home office, Arian sits in a gaming chair at ` +
  `his desk, headphones on, typing on a laptop beside ${view}. On the desk: ` +
  `a navy tumbler, a phone on a stand and a notebook. On the walls: a Queen ` +
  `concert poster, a framed, signed number 7 jersey and ${bat} bat-shaped ` +
  `light, above a cabinet of books, family photos, figures and an X-Wing ` +
  `diorama.`;

const ALT_V12_LAPTOP = v12LaptopAlt(
  "at dusk",
  "a window onto trees in pink evening light",
);

export const STILL_ALTS: Record<Breakpoint, string> = {
  laptop: ALT_V12_LAPTOP,
  tablet: ALT_V12_LAPTOP,
  mobile: ALT_V12_LAPTOP,
};

export const srcSetAttr = (s: StillSource) =>
  s.srcSet.map((x) => `${x.src} ${x.width}w`).join(", ");
