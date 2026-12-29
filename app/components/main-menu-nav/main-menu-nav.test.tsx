import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  default: ({ isOpen, reducedMotion, className }: HamburgerIconMockProps) => (
    <svg
      data-testid="menu-icon"
      data-open={isOpen}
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
      const { unmount } = render(<MainMenuNav options={fakeOptions} />);
      const toggle = screen.getByRole("button", { name: "Open menu" });
      fireEvent.click(toggle);

      expect(background).toHaveAttribute("inert");
      expect(toggle.closest("[inert]")).toBeNull();
      const links = screen.getAllByRole("link");
      expect(links[0].closest("[inert]")).toBeNull();

      links[links.length - 1].focus();
      fireEvent.keyDown(links[links.length - 1], { key: "Tab" });
      expect(toggle).toHaveFocus();

      fireEvent.keyDown(toggle, { key: "Tab", shiftKey: true });
      expect(links[links.length - 1]).toHaveFocus();

      fireEvent.keyDown(document.activeElement!, { key: "Escape" });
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
