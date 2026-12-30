import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import MainMenuNav from "./main-menu-nav";

const { useLocationMock } = vi.hoisted(() => ({
  useLocationMock: vi.fn(() => ({
    pathname: "/",
    state: null as null | { isMenuNavigation?: boolean },
  })),
}));

interface LinkMockProps extends ComponentProps<"a"> {
  to: string;
}

interface HamburgerIconMockProps {
  isOpen: boolean;
  reducedMotion?: boolean;
  className?: string;
  transition?: { duration?: number };
}

vi.mock("react-router", () => ({
  useLocation: useLocationMock,
  Link: ({ to, children, ...rest }: LinkMockProps) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("./hamburger-icon", () => ({
  default: ({
    isOpen,
    reducedMotion,
    className,
    transition,
  }: HamburgerIconMockProps) => (
    <svg
      data-testid="menu-icon"
      data-open={isOpen}
      data-duration={transition?.duration}
      data-reduced={Boolean(reducedMotion)}
      aria-hidden="true"
      className={className}
    />
  ),
}));

const matchMediaStub = (matches: boolean) =>
  vi.fn().mockImplementation(() => ({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));

beforeEach(() => {
  useLocationMock.mockReturnValue({ pathname: "/", state: null });
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: matchMediaStub(false),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const fakeOptions = [
  { id: "1", option: "Home", caption: "Start here", href: "/" },
  { id: "2", option: "About", caption: "Who I am", href: "/about" },
  { id: "3", option: "Projects", caption: "What I built", href: "/projects" },
];

describe("MainMenuNav", () => {
  it("renders the toggle button with data-open false when menu is initially closed", () => {
    render(<MainMenuNav options={fakeOptions} />);

    const toggle = screen.getByRole("button", { name: /^(Open|Close) menu$/ });
    expect(toggle).toBeInTheDocument();
    expect(screen.getByTestId("menu-icon")).toHaveAttribute(
      "data-open",
      "false",
    );
  });

  it("does not render the nav list when menu is initially closed", () => {
    render(<MainMenuNav options={fakeOptions} />);

    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows the nav list and sets data-open to true after clicking the toggle", () => {
    render(<MainMenuNav options={fakeOptions} />);

    fireEvent.click(
      screen.getByRole("button", { name: /^(Open|Close) menu$/ }),
    );

    expect(screen.getByRole("list")).toBeInTheDocument();
    expect(screen.getByTestId("menu-icon")).toHaveAttribute(
      "data-open",
      "true",
    );
  });

  it("renders one list item per option entry when the menu is open", () => {
    render(<MainMenuNav options={fakeOptions} />);

    fireEvent.click(
      screen.getByRole("button", { name: /^(Open|Close) menu$/ }),
    );

    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(screen.getByText("About")).toBeInTheDocument();
    expect(screen.getByText("Projects")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(fakeOptions.length);
  });

  it("removes the nav list from the DOM when the toggle is clicked a second time", async () => {
    render(<MainMenuNav options={fakeOptions} />);

    fireEvent.click(
      screen.getByRole("button", { name: /^(Open|Close) menu$/ }),
    );
    expect(screen.getByRole("list")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /^(Open|Close) menu$/ }),
    );

    // AnimatePresence mode="wait" keeps the exiting element mounted until its
    // exit animation settles — wait for the DOM to clear asynchronously.
    await waitFor(() => {
      expect(screen.queryByRole("list")).not.toBeInTheDocument();
    });
  });

  it("auto-closes the menu when navigation carries isMenuNavigation state", async () => {
    const { rerender } = render(<MainMenuNav options={fakeOptions} />);

    fireEvent.click(
      screen.getByRole("button", { name: /^(Open|Close) menu$/ }),
    );
    expect(screen.getByRole("list")).toBeInTheDocument();

    useLocationMock.mockReturnValue({
      pathname: "/about",
      state: { isMenuNavigation: true },
    });
    rerender(<MainMenuNav options={fakeOptions} />);

    await waitFor(() => {
      expect(screen.queryByRole("list")).not.toBeInTheDocument();
    });
  });
  it("exposes a native button with a name and expanded state", async () => {
    render(<MainMenuNav options={fakeOptions} />);
    const toggle = screen.getByRole("button", { name: "Open menu" });
    expect(toggle.tagName).toBe("BUTTON");
    expect(toggle).toHaveAttribute("type", "button");
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle);

    expect(screen.getByRole("button", { name: "Close menu" })).toBe(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("navigation", { name: "Main menu" }),
    ).toHaveAttribute("id", toggle.getAttribute("aria-controls"));

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => {
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    });
  });

  it("closes on Escape and returns focus to the toggle", async () => {
    render(<MainMenuNav options={fakeOptions} />);
    const toggle = screen.getByRole("button", { name: "Open menu" });
    fireEvent.click(toggle);
    const link = screen.getByRole("link", { name: /About/ });
    link.focus();

    fireEvent.keyDown(link, { key: "Escape" });

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
    await waitFor(() => {
      expect(screen.queryByRole("list")).not.toBeInTheDocument();
    });
  });

  it.each([false, true])(
    "uses the appropriate opening motion (reduced motion: %s)",
    (reduced) => {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        value: vi.fn((query: string) => ({
          matches: reduced && query === "(prefers-reduced-motion: reduce)",
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      });
      render(<MainMenuNav options={fakeOptions} />);
      fireEvent.click(screen.getByRole("button", { name: "Open menu" }));

      const item = screen.getAllByRole("listitem")[0];
      if (reduced) {
        expect(item.style.transform || "none").toBe("none");
      } else {
        expect(item.style.transform).toContain("translateY(-100px)");
      }
      expect(screen.getByTestId("menu-icon")).toHaveAttribute(
        "data-reduced",
        String(reduced),
      );
    },
  );

  it("makes the background inert while open and restores it when closed", async () => {
    const background = document.createElement("main");
    const alreadyInert = document.createElement("aside");
    alreadyInert.setAttribute("inert", "");
    document.body.append(background, alreadyInert);
    try {
      const { container, unmount } = render(
        <MainMenuNav options={fakeOptions} />,
      );
      const toggle = screen.getByRole("button", { name: "Open menu" });
      fireEvent.click(toggle);

      expect(background).toHaveAttribute("inert");
      expect(container).not.toHaveAttribute("inert");
      const links = screen
        .getAllByRole("link")
        .filter((link) => !link.closest("[data-menu-credit]"));

      links[links.length - 1].focus();
      fireEvent.keyDown(links[links.length - 1], { key: "Tab" });
      expect(toggle).toHaveFocus();

      fireEvent.keyDown(toggle, { key: "Tab", shiftKey: true });
      expect(links[links.length - 1]).toHaveFocus();

      fireEvent.keyDown(links[links.length - 1], { key: "Escape" });
      expect(background).not.toHaveAttribute("inert");
      expect(alreadyInert).toHaveAttribute("inert");
      expect(toggle).toHaveFocus();
      await waitFor(() => {
        expect(screen.queryByRole("list")).not.toBeInTheDocument();
      });
      unmount();
    } finally {
      background.remove();
      alreadyInert.remove();
    }
  });
});

describe("MainMenuNav interruption", () => {
  let now = 0;
  let next = 0;
  let queue = new Map<number, FrameRequestCallback>();

  beforeEach(() => {
    now = 0;
    next = 0;
    queue = new Map();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      next++;
      queue.set(next, cb);
      return next;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      queue.delete(id);
    });
  });

  function setup(reduced: boolean) {
    const preference = { reduced };
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn((query: string) => ({
        matches:
          query === "(prefers-reduced-motion: reduce)" && preference.reduced,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
    render(<MainMenuNav options={fakeOptions} />);
    const toggle = screen.getByRole("button", { name: "Open menu" });

    function state() {
      const menu = screen.queryByRole("navigation", { name: "Main menu" });
      if (!menu) return { mounted: false, alpha: 0, visible: 0, full: false };
      const bg = menu.style.backgroundColor;
      const alpha = bg.startsWith("rgba")
        ? Number(bg.split(",")[3].replace(")", ""))
        : 1;
      const items = within(menu).getAllByRole("listitem");
      return {
        mounted: true,
        alpha,
        visible: items.filter((item) => Number(item.style.opacity) > 0).length,
        full: items.every((item) => Number(item.style.opacity) === 1),
      };
    }
    const samples: ReturnType<typeof state>[] = [];
    function advance(
      ms: number,
      stop?: (s: ReturnType<typeof state>) => boolean,
    ) {
      for (let elapsed = 0; elapsed < ms; elapsed += 1000 / 60) {
        now += 1000 / 60;
        const callbacks = [...queue.values()];
        queue.clear();
        act(() => {
          callbacks.forEach((cb) => cb(now));
        });
        const s = state();
        samples.push(s);
        if (stop?.(s)) return;
      }
    }
    return { toggle, state, samples, advance, preference };
  }

  it.each([false, true])(
    "keeps menu text hidden until the backdrop is opaque after interruptions (reduced: %s)",
    (reduced) => {
      const { toggle, state, samples, advance } = setup(reduced);
      const translucent = (s: ReturnType<typeof state>) =>
        s.alpha > 0.2 && s.alpha < 0.8;

      fireEvent.click(toggle);
      advance(500, translucent);
      expect(state().alpha).toBeGreaterThan(0.2);
      expect(state().alpha).toBeLessThan(1);

      // Close during the entrance fade.
      fireEvent.click(toggle);
      advance(500);
      expect(state().mounted).toBe(false);

      fireEvent.click(toggle);
      advance(1500);
      expect(state().full).toBe(true);

      // Reopen during the exit fade.
      fireEvent.click(toggle);
      advance(1500, translucent);
      expect(state().mounted).toBe(true);
      expect(state().alpha).toBeGreaterThan(0.2);
      expect(state().alpha).toBeLessThan(1);
      fireEvent.click(toggle);
      const before = samples.length;
      advance(1500);
      const reopened = samples.slice(before);
      expect(
        reopened.some((s) => s.alpha > 0 && s.alpha < 1 && s.visible === 0),
      ).toBe(true);
      expect(state().alpha).toBe(1);
      expect(state().full).toBe(true);

      // Rapid repeated toggles still settle in the requested state.
      fireEvent.click(toggle);
      advance(50);
      fireEvent.click(toggle);
      advance(50);
      fireEvent.click(toggle);
      advance(2000);
      expect(state().mounted).toBe(false);
      expect(samples.filter((s) => s.visible > 0 && s.alpha < 1)).toEqual([]);
    },
  );

  it("morphs the icon while the tiles leave and reads reduced motion live", () => {
    const { toggle, state, advance, preference } = setup(false);
    fireEvent.click(toggle);
    advance(1500);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByTestId("menu-icon")).toHaveAttribute(
      "data-open",
      "false",
    );
    // Three tiles: 300 ms each, staggered by 80 ms.
    expect(screen.getByTestId("menu-icon")).toHaveAttribute(
      "data-duration",
      "0.46",
    );
    advance(100);
    expect(state().visible).toBeGreaterThan(0);
    fireEvent.click(toggle);
    advance(1500);
    expect(state().full).toBe(true);

    preference.reduced = true;
    fireEvent.click(toggle);
    advance(50);
    expect(state().visible).toBeGreaterThan(0);
    expect(screen.getByTestId("menu-icon")).toHaveAttribute(
      "data-reduced",
      "true",
    );
    for (const item of screen.getAllByRole("listitem")) {
      expect(item).toHaveStyle({ transform: "none" });
    }
    advance(400);
    expect(state().mounted).toBe(false);
  });
});
