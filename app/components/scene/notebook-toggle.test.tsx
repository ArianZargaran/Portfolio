/* eslint-disable testing-library/no-container, testing-library/no-node-access --
   the notebook art is aria-hidden decoration, checked by class and data-nb. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRoutesStub } from "react-router";

import { overlayOpen } from "~/scene/hero/freeze";

import { SceneShell } from "./scene-shell";

function mockMedia(laptop: boolean, reduced = false) {
  window.matchMedia = ((q: string) =>
    ({
      matches: q.includes("min-width: 1025px")
        ? laptop
        : q.includes("prefers-reduced-motion: reduce")
          ? reduced
          : false,
      media: q,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      onchange: null,
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
}

async function mount() {
  const Stub = createRoutesStub([
    { path: "/", Component: () => <SceneShell /> },
    { path: "/articles", Component: () => <h1>Articles</h1> },
  ]);
  render(<Stub initialEntries={["/"]} />);
  await screen.findAllByRole("navigation", { name: "Scene" });
  const laptopNav = screen
    .getAllByRole("navigation", { name: "Scene" })
    .find((n) => n.className.includes("scene_hits--laptop"))!;
  const link = laptopNav.querySelector<HTMLAnchorElement>(
    '.scene_hit[data-object="notebook"]',
  )!;
  const hh = document.querySelector<HTMLElement>(".hh")!;
  if (link.closest(".scene_hits--laptop")) {
    await waitFor(() =>
      expect(
        link.hasAttribute("aria-expanded") ||
          window.matchMedia("(min-width: 1025px)").matches === false,
      ).toBe(true),
    );
  }
  return { link, hh };
}

const endSeq = (hh: HTMLElement) => {
  const e = new Event("animationend", { bubbles: true });
  Object.defineProperty(e, "animationName", { value: "hh-nb-seq" });
  fireEvent(hh.querySelector(".hh_nb-seq")!, e);
};

const original = window.matchMedia;
afterEach(() => {
  window.matchMedia = original;
});

describe("notebook click toggle + Articles entry (laptop)", () => {
  it("loads the frames on first hover, and hover alone does not open it", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    expect(hh).not.toHaveAttribute("data-nb-ready");
    fireEvent.pointerEnter(link);
    expect(hh).toHaveAttribute("data-nb-ready");
    expect(hh).not.toHaveAttribute("data-nb");
    expect(link).toHaveAttribute("aria-expanded", "false");
  });

  it("1st click opens, stays open after mouse-out, label becomes Read articles →, no /articles nav yet", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    expect(fireEvent.click(link)).toBe(false); // default prevented
    expect(hh).toHaveAttribute("data-nb", "opening");
    expect(link).toHaveAttribute("aria-expanded", "true");
    expect(link).toHaveTextContent("Notebook");
    endSeq(hh);
    expect(hh).toHaveAttribute("data-nb", "open");
    expect(link).toHaveTextContent("Read articles →");
    expect(link).toHaveAccessibleName("Read articles");
    fireEvent.pointerLeave(link);
    fireEvent.mouseOut(link);
    expect(hh).toHaveAttribute("data-nb", "open");
    expect(
      screen.queryByRole("heading", { name: "Articles" }),
    ).not.toBeInTheDocument();
    expect(link).toHaveAttribute("href", "/articles");
  });

  it("clicking the open notebook goes to /articles", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    fireEvent.click(link);
    endSeq(hh);
    expect(hh).toHaveAttribute("data-nb", "open");
    fireEvent.click(link);
    expect(
      await screen.findByRole("heading", { name: "Articles" }),
    ).toBeInTheDocument();
  });

  it("clicking the open notebook's label goes to /articles", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    fireEvent.click(link);
    endSeq(hh);
    const label = link.querySelector(".scene_hit-label")!;
    expect(label).toHaveTextContent("Read articles →");
    fireEvent.click(label);
    expect(
      await screen.findByRole("heading", { name: "Articles" }),
    ).toBeInTheDocument();
  });

  it("a pointer press outside the open notebook closes it in reverse, no nav, label back to Notebook", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    fireEvent.click(link);
    endSeq(hh);
    fireEvent.pointerDown(link); // press on the notebook itself: stays open
    expect(hh).toHaveAttribute("data-nb", "open");
    fireEvent.pointerDown(document.body);
    expect(hh).toHaveAttribute("data-nb", "closing");
    expect(link).toHaveAttribute("aria-expanded", "false");
    expect(link).toHaveTextContent("Notebook");
    endSeq(hh);
    expect(hh).not.toHaveAttribute("data-nb");
    expect(
      screen.queryByRole("heading", { name: "Articles" }),
    ).not.toBeInTheDocument();
    // closed again: the next click opens instead of navigating
    fireEvent.click(link);
    expect(hh).toHaveAttribute("data-nb", "opening");
  });

  it("Esc closes the open notebook without navigating", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    fireEvent.click(link);
    endSeq(hh);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(hh).toHaveAttribute("data-nb", "closing");
    endSeq(hh);
    expect(hh).not.toHaveAttribute("data-nb");
    expect(link).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("heading", { name: "Articles" }),
    ).not.toBeInTheDocument();
  });

  it("a click mid-opening turns the notebook around (close), and mid-closing reopens", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    fireEvent.click(link);
    expect(hh).toHaveAttribute("data-nb", "opening");
    fireEvent.click(link);
    expect(hh).toHaveAttribute("data-nb", "closing");
    expect(link).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(link);
    expect(hh).toHaveAttribute("data-nb", "opening");
    endSeq(hh);
    expect(hh).toHaveAttribute("data-nb", "open");
    expect(
      screen.queryByRole("heading", { name: "Articles" }),
    ).not.toBeInTheDocument();
  });

  it("keyboard: Enter opens, then Enter goes to /articles", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    link.focus();
    expect(hh).toHaveAttribute("data-nb-ready");
    fireEvent.click(link, { detail: 0 }); // Enter on a link fires a click
    endSeq(hh);
    expect(hh).toHaveAttribute("data-nb", "open");
    expect(link).not.toHaveAttribute("aria-expanded");
    fireEvent.click(link, { detail: 0 });
    expect(
      await screen.findByRole("heading", { name: "Articles" }),
    ).toBeInTheDocument();
  });

  it("keyboard: Space opens, then Space goes to /articles", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    link.focus();
    fireEvent.keyDown(link, { key: " " });
    expect(hh).toHaveAttribute("data-nb", "opening");
    endSeq(hh);
    expect(hh).toHaveAttribute("data-nb", "open");
    fireEvent.keyDown(link, { key: " " });
    expect(
      await screen.findByRole("heading", { name: "Articles" }),
    ).toBeInTheDocument();
  });

  it("reduced motion: instant open and close, no animation state; 2nd click navigates", async () => {
    mockMedia(true, true);
    const { link, hh } = await mount();
    fireEvent.click(link);
    expect(hh).toHaveAttribute("data-nb", "open");
    expect(link).toHaveTextContent("Read articles →");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(hh).not.toHaveAttribute("data-nb");
    expect(link).toHaveTextContent("Notebook");
    fireEvent.click(link);
    expect(hh).toHaveAttribute("data-nb", "open");
    fireEvent.click(link);
    expect(
      await screen.findByRole("heading", { name: "Articles" }),
    ).toBeInTheDocument();
  });

  it("frozen hero: instant open, outside press closes instantly", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    hh.closest(".scene_frame")!.setAttribute("data-frozen", "");
    fireEvent.click(link);
    expect(hh).toHaveAttribute("data-nb", "open");
    fireEvent.pointerDown(document.body);
    expect(hh).not.toHaveAttribute("data-nb");
  });

  it.each([false, true])(
    "ARIA: closed notebook opens on the desk; open notebook is a plain Articles link (reduced motion: %s)",
    async (reduced) => {
      mockMedia(true, reduced);
      const { link, hh } = await mount();
      const closed = () => {
        expect(
          screen.getByRole("link", { name: "Open notebook on the desk" }),
        ).toBe(link);
        expect(link).toHaveAttribute("aria-expanded", "false");
        expect(link).toHaveTextContent("Notebook");
      };
      const opened = () => {
        expect(hh).toHaveAttribute("data-nb", "open");
        const openLink = screen.getByRole("link", { name: "Read articles" });
        expect(openLink).toBe(link);
        expect(openLink).toHaveAttribute("href", "/articles");
        expect(openLink).not.toHaveAttribute("aria-expanded");
        expect(openLink).not.toHaveAttribute("role");
        expect(overlayOpen(document)).toBe(true);
      };
      closed();
      expect(overlayOpen(document)).toBe(false);
      fireEvent.click(link);
      if (!reduced) endSeq(hh);
      opened();
      fireEvent.keyDown(document, { key: "Escape" });
      if (!reduced) endSeq(hh);
      closed();
      expect(overlayOpen(document)).toBe(false);
      fireEvent.click(link);
      if (!reduced) endSeq(hh);
      opened();
      fireEvent.pointerDown(document.body);
      if (!reduced) endSeq(hh);
      closed();
    },
  );

  it("tablet / mobile keep the /articles link", async () => {
    mockMedia(false);
    const { link, hh } = await mount();
    expect(link).toHaveAccessibleName("Notebook");
    fireEvent.click(link);
    expect(hh).not.toHaveAttribute("data-nb");
    expect(
      await screen.findByRole("heading", { name: "Articles" }),
    ).toBeInTheDocument();
  });
});
