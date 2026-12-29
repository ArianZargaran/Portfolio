/**
 * Notebook click toggle (laptop composition). Loaded lazily by hotspot-hover.tsx
 * after mount so the always-loaded scene chunk stays inside its budget.
 *
 * Articles entry (Ari, Dec 29 2026): the 1st click / Enter / Space opens the
 * notebook on the desk as before; once it is open, the next click / Enter /
 * Space on the notebook (or its label) follows the link to /articles. The
 * open notebook closes without navigating on Esc, or on a pointer press
 * anywhere outside the notebook and its label.
 */
const NB_LINK =
  '.scene_hits--laptop .scene_hit[data-object="notebook"]:not([aria-hidden])';
const LAPTOP = "(min-width: 1025px)";
const REDUCED = "(prefers-reduced-motion: reduce)";
const OPEN_LABEL = "Read articles →";

export function bindNotebookToggle(hh: HTMLElement) {
  const frame = hh?.closest<HTMLElement>(".scene_frame");
  const link = frame?.querySelector<HTMLAnchorElement>(NB_LINK);
  if (!hh || !frame || !link) return;
  const seq = hh.querySelector<HTMLElement>(".hh_nb-seq");
  const label = link.querySelector<HTMLElement>(".scene_hit-label");
  const closedLabel = label?.textContent ?? "";
  const laptop = window.matchMedia(LAPTOP);
  let state = "";
  const setAria = () => {
    // Once open, activating the notebook navigates to /articles.
    if (state === "open") link.removeAttribute("aria-expanded");
    else link.setAttribute("aria-expanded", String(state === "opening"));
    if (laptop.matches)
      link.setAttribute(
        "aria-label",
        state === "open" ? "Read articles" : "Open notebook on the desk",
      );
    else link.removeAttribute("aria-label");
  };
  const set = (s: string) => {
    state = s;
    if (s) hh.setAttribute("data-nb", s);
    else hh.removeAttribute("data-nb");
    setAria();
    if (label) label.textContent = s === "open" ? OPEN_LABEL : closedLabel;
  };
  const sync = () => {
    if (laptop.matches) setAria();
    else set("");
  };
  const ready = () => hh.setAttribute("data-nb-ready", "");
  const still = () =>
    window.matchMedia(REDUCED).matches || frame.hasAttribute("data-frozen");
  // How far open the painted sequence is right now (0 = closed, 1 = open).
  const progress = () => {
    const a = seq
      ?.getAnimations?.()
      .find((x) => (x as CSSAnimation).animationName === "hh-nb-seq");
    const d = Number(a?.effect?.getTiming().duration) || 520;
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
    const d = Number(a.effect?.getTiming().duration) || 520;
    a.currentTime = (next === "closing" ? 1 - p : p) * d;
  };
  const close = () => {
    if (still()) set("");
    else if (state === "opening") reverseTo("closing");
    else if (state === "open") set("closing");
  };
  const toggle = () => {
    ready();
    if (still()) {
      set(state === "open" || state === "opening" ? "" : "open");
    } else if (state === "opening") reverseTo("closing");
    else if (state === "closing") reverseTo("opening");
    else set("opening");
  };
  const onClick = (e: MouseEvent) => {
    if (!laptop.matches || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    // Open: the link goes to /articles (React Router handles the click).
    if (state === "open") return;
    e.preventDefault();
    toggle();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!laptop.matches || (e.key !== " " && e.key !== "Spacebar")) return;
    e.preventDefault();
    if (e.repeat) return;
    // Links do not activate on Space, so follow the link ourselves.
    if (state === "open") link.click();
    else toggle();
  };
  const onEsc = (e: KeyboardEvent) => {
    if (!laptop.matches || e.key !== "Escape") return;
    if (state === "open" || state === "opening") close();
  };
  const onOutside = (e: PointerEvent) => {
    if (!laptop.matches || e.button !== 0) return;
    if (state !== "open" && state !== "opening") return;
    if (e.target instanceof Node && link.contains(e.target)) return;
    close();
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
  document.addEventListener("keydown", onEsc);
  document.addEventListener("pointerdown", onOutside);
  hh.addEventListener("animationend", onEnd);
  return () => {
    laptop.removeEventListener("change", sync);
    link.removeEventListener("pointerenter", ready);
    link.removeEventListener("focus", ready);
    link.removeEventListener("click", onClick);
    link.removeEventListener("keydown", onKey);
    document.removeEventListener("keydown", onEsc);
    document.removeEventListener("pointerdown", onOutside);
    hh.removeEventListener("animationend", onEnd);
    link.removeAttribute("aria-expanded");
    link.removeAttribute("aria-label");
    if (label) label.textContent = closedLabel;
  };
}
