/* eslint-disable testing-library/no-container, testing-library/no-node-access --
   the notebook art is aria-hidden decoration, checked by class and data-nb. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRoutesStub } from "react-router";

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
      expect(link.hasAttribute("aria-expanded") || window.matchMedia("(min-width: 1025px)").matches === false).toBe(true),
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

describe("notebook click toggle (laptop)", () => {
  it("loads the frames on first hover, and hover alone does not open it", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    expect(hh).not.toHaveAttribute("data-nb-ready");
    fireEvent.pointerEnter(link);
    expect(hh).toHaveAttribute("data-nb-ready");
    expect(hh).not.toHaveAttribute("data-nb");
    expect(link).toHaveAttribute("aria-expanded", "false");
  });

  it("1st click opens, stays open after mouse-out, 2nd click closes in reverse, no /articles nav", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    expect(fireEvent.click(link)).toBe(false); // default prevented
    expect(hh).toHaveAttribute("data-nb", "opening");
    expect(link).toHaveAttribute("aria-expanded", "true");
    endSeq(hh);
    expect(hh).toHaveAttribute("data-nb", "open");
    fireEvent.pointerLeave(link);
    fireEvent.mouseOut(link);
    expect(hh).toHaveAttribute("data-nb", "open");
    expect(
      screen.queryByRole("heading", { name: "Articles" }),
    ).not.toBeInTheDocument();
    fireEvent.click(link);
    expect(hh).toHaveAttribute("data-nb", "closing");
    expect(link).toHaveAttribute("aria-expanded", "false");
    endSeq(hh);
    expect(hh).not.toHaveAttribute("data-nb");
    expect(
      screen.queryByRole("heading", { name: "Articles" }),
    ).not.toBeInTheDocument();
    expect(link).toHaveAttribute("href", "/articles");
  });

  it("a click mid-animation turns the notebook around (open -> close, close -> open)", async () => {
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
    fireEvent.click(link);
    expect(hh).toHaveAttribute("data-nb", "closing");
    endSeq(hh);
    expect(hh).not.toHaveAttribute("data-nb");
    expect(
      screen.queryByRole("heading", { name: "Articles" }),
    ).not.toBeInTheDocument();
  });

  it("keyboard: Enter (click) and Space toggle the notebook", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    link.focus();
    expect(hh).toHaveAttribute("data-nb-ready");
    fireEvent.click(link, { detail: 0 });
    endSeq(hh);
    expect(hh).toHaveAttribute("data-nb", "open");
    fireEvent.keyDown(link, { key: " " });
    expect(hh).toHaveAttribute("data-nb", "closing");
    endSeq(hh);
    expect(hh).not.toHaveAttribute("data-nb");
    fireEvent.keyDown(link, { key: " " });
    expect(hh).toHaveAttribute("data-nb", "opening");
  });

  it("reduced motion: instant open and close, no animation state", async () => {
    mockMedia(true, true);
    const { link, hh } = await mount();
    fireEvent.click(link);
    expect(hh).toHaveAttribute("data-nb", "open");
    fireEvent.click(link);
    expect(hh).not.toHaveAttribute("data-nb");
  });

  it("frozen hero: instant open and close", async () => {
    mockMedia(true);
    const { link, hh } = await mount();
    hh.closest(".scene_frame")!.setAttribute("data-frozen", "");
    fireEvent.click(link);
    expect(hh).toHaveAttribute("data-nb", "open");
    fireEvent.click(link);
    expect(hh).not.toHaveAttribute("data-nb");
  });

  it("tablet / mobile keep the /articles link", async () => {
    mockMedia(false);
    const { link, hh } = await mount();
    fireEvent.click(link);
    expect(hh).not.toHaveAttribute("data-nb");
    expect(
      await screen.findByRole("heading", { name: "Articles" }),
    ).toBeInTheDocument();
  });
});
