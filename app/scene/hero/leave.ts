/**
 * Leaving home (hero polish, Ari t1040s5679). HeroMount calls `heroLeft()`
 * when it unmounts: the visitor left the home page (a hotspot opened a
 * content page, or a deep link zoomed the scene), not a resize or a reduced
 * motion switch, where HeroMount stays and only the player unmounts. The
 * lazy reactions chunk registers what to do (abort the reaction clip
 * downloads still in flight); nothing happens if it never loaded. Kept
 * tiny: it sits on the critical path with HeroMount.
 */
let leave: (() => void) | undefined;

/** The reactions chunk's leave handler (the latest one wins). */
export const onHeroLeave = (f: () => void) => {
  leave = f;
};

export const heroLeft = () => leave?.();
