interface Item {
  el: HTMLElement;
  opacity: number;
  x: number;
  y: number;
}

export interface MenuAnimation {
  menu: HTMLElement;
  backdrop: number;
  items: Item[];
  credit?: HTMLElement | null;
}

interface Options {
  reduced: () => boolean;
  wide: () => boolean;
  onClosed: () => void;
}

// Cubic-bezier approximation; the endpoints are exact.
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const curve = (t: number, a: number, b: number) =>
    3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 12; i++) {
      if (curve(t, x1, x2) < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return curve(t, y1, y2);
  };
}
const easeIn = bezier(0.42, 0, 1, 1);
const easeOut = bezier(0, 0, 0.58, 1);
const linear = (t: number) => t;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function render(state: MenuAnimation) {
  state.menu.style.backgroundColor = `rgba(27, 22, 34, ${state.backdrop})`;
  if (state.credit) {
    const opacity = state.items.reduce(
      (max, item) => Math.max(max, item.opacity),
      0,
    );
    state.credit.style.opacity = String(state.backdrop < 1 ? 0 : opacity);
  }
  for (const item of state.items) {
    // Menu text is never painted over a translucent backdrop.
    if (state.backdrop < 1) item.opacity = 0;
    item.el.style.opacity = String(item.opacity);
    item.el.style.transform =
      item.x === 0 && item.y === 0
        ? "none"
        : `translateX(${item.x}px) translateY(${item.y}px)`;
  }
}

export function createMenuAnimation(
  menu: HTMLElement,
  wide: boolean,
  reduced: boolean,
): MenuAnimation {
  const state: MenuAnimation = {
    menu,
    backdrop: 0,
    items: Array.from(menu.querySelectorAll<HTMLElement>("ul > li"))
      .filter((el) => el.parentElement?.parentElement === menu)
      .map((el) => ({
        el,
        opacity: 0,
        x: reduced || !wide ? 0 : 100,
        y: reduced || wide ? 0 : -100,
      })),
  };
  state.credit = menu.querySelector<HTMLElement>(":scope > [data-menu-credit]");
  render(state);
  return state;
}

/** Each phase starts from the values actually rendered when it was interrupted.
 * Cancelling a frame also cancels every later phase of that sequence. */
const noop = () => undefined;

export function animateMenu(
  state: MenuAnimation,
  open: boolean,
  options: Options,
) {
  let frame = 0;
  let cancelled = false;

  const tween = (
    duration: number,
    update: (elapsed: number) => void,
    done: () => void,
  ) => {
    let start: number | null = null;
    frame = requestAnimationFrame(function tick(now) {
      if (cancelled) return;
      if (start === null) start = now;
      // The first callback paints the current state before time advances.
      const elapsed = Math.max(0, now - start);
      update(elapsed);
      render(state);
      if (cancelled) return;
      if (elapsed >= duration) done();
      else frame = requestAnimationFrame(tick);
    });
  };

  const fadeBackdrop = (target: number, done: () => void) => {
    const from = state.backdrop;
    if (from === target) {
      done();
      return;
    }
    const full = options.reduced() ? 120 : 160;
    tween(
      full,
      (elapsed) => {
        const t = Math.min(1, elapsed / full);
        state.backdrop = lerp(from, target, target === 1 ? easeOut(t) : t);
        if (t === 1) state.backdrop = target;
      },
      done,
    );
  };

  const moveTiles = (show: boolean, done: () => void) => {
    const reduced = options.reduced();
    const wide = options.wide();
    const duration = reduced ? 120 : show ? 350 : 300;
    const stagger = reduced ? 0 : show ? 60 : 80;
    const reverse = show ? wide : !wide;
    const ease = reduced ? linear : show ? easeOut : easeIn;
    const from = state.items.map((item) => ({ ...item }));
    const target = {
      opacity: show ? 1 : 0,
      x: show || reduced || !wide ? 0 : 100,
      y: show || reduced || wide ? 0 : -100,
    };
    const settled = from.every((item) => item.opacity === target.opacity);
    if (settled) {
      done();
      return;
    }
    const count = state.items.length;
    const total = duration + stagger * Math.max(0, count - 1);

    tween(
      total,
      (elapsed) => {
        state.items.forEach((item, index) => {
          const order = reverse ? count - 1 - index : index;
          const t = Math.min(
            1,
            Math.max(0, (elapsed - order * stagger) / duration),
          );
          const eased = ease(t);
          if (t === 0) return;
          item.opacity = lerp(from[index].opacity, target.opacity, eased);
          if (reduced) {
            item.x = 0;
            item.y = 0;
          } else {
            item.x = lerp(from[index].x, target.x, eased);
            item.y = lerp(from[index].y, target.y, eased);
          }
        });
      },
      done,
    );
  };

  if (open) {
    fadeBackdrop(1, () => moveTiles(true, noop));
  } else {
    moveTiles(false, () => {
      fadeBackdrop(0, options.onClosed);
    });
  }

  return () => {
    cancelled = true;
    cancelAnimationFrame(frame);
  };
}
