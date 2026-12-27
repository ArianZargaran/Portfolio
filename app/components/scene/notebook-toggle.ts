/**
 * Notebook click toggle (laptop composition). Loaded lazily by hotspot-hover.tsx
 * after mount so the always-loaded scene chunk stays inside its budget.
 */
const NB_LINK =
  '.scene_hits--laptop .scene_hit[data-object="notebook"]:not([aria-hidden])';
const LAPTOP = "(min-width: 1025px)";
const REDUCED = "(prefers-reduced-motion: reduce)";

export function bindNotebookToggle(hh: HTMLElement) {
  const frame = hh?.closest<HTMLElement>(".scene_frame");
  const link = frame?.querySelector<HTMLAnchorElement>(NB_LINK);
  if (!hh || !frame || !link) return;
  const seq = hh.querySelector<HTMLElement>(".hh_nb-seq");
  const laptop = window.matchMedia(LAPTOP);
  let state = "";
  const set = (s: string) => {
    state = s;
    if (s) hh.setAttribute("data-nb", s);
    else hh.removeAttribute("data-nb");
    link.setAttribute("aria-expanded", String(s === "opening" || s === "open"));
  };
  const sync = () => {
    if (laptop.matches) {
      link.setAttribute(
        "aria-expanded",
        String(state === "opening" || state === "open"),
      );
    } else {
      link.removeAttribute("aria-expanded");
      set("");
    }
  };
  const ready = () => hh.setAttribute("data-nb-ready", "");
  const still = () =>
    window.matchMedia(REDUCED).matches || frame.hasAttribute("data-frozen");
  // How far open the painted sequence is right now (0 = closed, 1 = open).
  const progress = () => {
    const a = seq
      ?.getAnimations?.()
      .find((x) => (x as CSSAnimation).animationName === "hh-nb-seq");
    const d = Number(a?.effect?.getTiming().duration) || 960;
    const t = Math.min(1, Math.max(0, Number(a?.currentTime ?? 0) / d));
    return state === "closing" ? 1 - t : t;
  };
  // Start the opposite direction from the frame currently on screen, so a
  // click mid-animation turns the notebook around without a visual jump.
  const reverseTo = (next: "opening" | "closing") => {
    const p = progress();
    set(next);
    const a = seq
      ?.getAnimations?.()
      .find((x) => (x as CSSAnimation).animationName === "hh-nb-seq");
    if (!a) return;
    const d = Number(a.effect?.getTiming().duration) || 960;
    a.currentTime = (next === "closing" ? 1 - p : p) * d;
  };
  const toggle = () => {
    ready();
    if (still()) {
      set(state === "open" || state === "opening" ? "" : "open");
    } else if (state === "opening") reverseTo("closing");
    else if (state === "closing") reverseTo("opening");
    else if (state === "open") set("closing");
    else set("opening");
  };
  const onClick = (e: MouseEvent) => {
    if (!laptop.matches || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    toggle();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!laptop.matches || (e.key !== " " && e.key !== "Spacebar")) return;
    e.preventDefault();
    if (!e.repeat) toggle();
  };
  const onEnd = (e: AnimationEvent) => {
    if (e.animationName !== "hh-nb-seq") return;
    if (state === "opening") set("open");
    else if (state === "closing") set("");
  };
  sync();
  laptop.addEventListener("change", sync);
  link.addEventListener("pointerenter", ready);
  link.addEventListener("focus", ready);
  link.addEventListener("click", onClick);
  link.addEventListener("keydown", onKey);
  hh.addEventListener("animationend", onEnd);
  return () => {
    laptop.removeEventListener("change", sync);
    link.removeEventListener("pointerenter", ready);
    link.removeEventListener("focus", ready);
    link.removeEventListener("click", onClick);
    link.removeEventListener("keydown", onKey);
    hh.removeEventListener("animationend", onEnd);
    link.removeAttribute("aria-expanded");
  };
}
