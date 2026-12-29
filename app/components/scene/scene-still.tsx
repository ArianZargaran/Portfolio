import { FALLBACK_HERO_PACK, type HeroPack } from "~/scene/hero-packs";
import { STILL_SOURCES, srcSetAttr } from "~/scene/still";

const LAPTOP = STILL_SOURCES.find((s) => s.breakpoint === "laptop")!;

/**
 * Server-rendered still of the scene (works with no JS).
 *
 * Every viewport shows the approved V12 painting (1440x900) for the
 * server-resolved time-of-day hero pack (scene/hero-packs.ts). Desktop
 * (>=1025px) layers hero motion and hotspots over it; tablet and mobile
 * (<=1024px) show the full, uncropped still above a visible list of all
 * 7 pages (Ari, Dec 29, 2026).
 */
export function SceneStill({
  decorative = false,
  priority = false,
  pack = FALLBACK_HERO_PACK,
}: {
  /** Hero pack whose V12 still to show. */
  pack?: HeroPack;
  /** True when a nearby text alternative already describes the scene. */
  decorative?: boolean;
  /** LCP image: load eagerly with high fetch priority. */
  priority?: boolean;
}) {
  const laptop = { ...LAPTOP, srcSet: pack.laptop.srcSet };
  const picture = (
    <picture className="scene-still_picture">
      <img
        className="scene-still_img"
        src={laptop.srcSet[laptop.srcSet.length - 1].src}
        srcSet={srcSetAttr(laptop)}
        sizes="100vw"
        width={LAPTOP.width}
        height={LAPTOP.height}
        alt=""
        decoding="async"
        loading={priority ? "eager" : "lazy"}
        // React 18 doesn't know fetchPriority yet; lowercase passes through.
        {...{ fetchpriority: priority ? "high" : "auto" }}
      />
    </picture>
  );
  if (decorative) return picture;
  return (
    <>
      {picture}
      <span
        role="img"
        aria-label={pack.laptop.alt}
        className="scene-still_alt scene-still_alt--laptop"
        data-breakpoint="laptop"
      />
    </>
  );
}
