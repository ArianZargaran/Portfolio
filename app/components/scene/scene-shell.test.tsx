import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";

import { HIT_OBJECTS } from "~/scene/hit-areas";

import { INTERIM_PAGES, SceneShell } from "./scene-shell";

const mountShell = async (focus?: string) => {
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => <SceneShell focus={focus} decorative={Boolean(focus)} />,
    },
  ]);
  render(<Stub initialEntries={["/"]} />);
  return screen.findAllByRole("navigation", { name: "Scene" });
};

describe("<SceneShell>", () => {
  it("renders the desktop hotspot nav with a named link for all 7 routes", async () => {
    const navs = await mountShell();
    expect(navs).toHaveLength(1);
    const links = within(navs[0]).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href")).sort()).toEqual(
      HIT_OBJECTS.map((o) => o.href).sort(),
    );
  });

  it("renders the interim tablet/mobile page list below the still with all 7 routes", async () => {
    await mountShell();
    const pagesNav = screen.getByRole("navigation", { name: "Pages" });
    const links = within(pagesNav).getAllByRole("link");
    expect(links).toHaveLength(7);
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/work",
      "/about",
      "/resume",
      "/case-studies",
      "/contact",
      "/articles",
      "/podcast",
    ]);
    for (const page of INTERIM_PAGES) {
      expect(
        within(pagesNav).getByRole("link", { name: new RegExp(page.label) }),
      ).toHaveAttribute("href", page.href);
    }
  });

  it("omits the interim page list on zoomed deep-link routes", async () => {
    await mountShell("laptop");
    expect(
      screen.queryByRole("navigation", { name: "Pages" }),
    ).not.toBeInTheDocument();
  });

  it("stacks the laptop hotspots by z-index (phone above notebook) without changing the tab order", async () => {
    await mountShell();
    const laptop = screen
      .getAllByRole("navigation", { name: "Scene" })
      .find((n) => n.getAttribute("class")?.includes("scene_hits--laptop"))!;
    const links = within(laptop).getAllByRole("link", { hidden: true });
    const z = (id: string) =>
      Number(
        /z-index:\s*(\d+)/.exec(
          links
            .find((a) => a.getAttribute("data-object") === id)!
            .getAttribute("style") ?? "",
        )?.[1],
      );
    expect(z("phone")).toBeGreaterThan(z("notebook"));
    expect(z("lego")).toBeGreaterThan(z("bookshelf"));
    expect(z("headphones")).toBeGreaterThan(z("laptop"));
    expect(
      links
        .filter((a) => a.getAttribute("tabindex") === null)
        .map((a) => a.getAttribute("data-object")),
    ).toEqual([
      "laptop",
      "queen-poster",
      "bookshelf",
      "lego",
      "phone",
      "notebook",
      "headphones",
    ]);
  });

  it("server-renders the V12 still eagerly for all viewports with no v3.2 placeholder collages", async () => {
    await mountShell();
    const img = screen.getByRole("presentation");
    expect(img).toHaveAttribute("loading", "eager");
    expect(img).toHaveAttribute(
      "srcset",
      "/scene/home-office.desk.coding.dusk.clear/laptop-960.webp 960w, /scene/home-office.desk.coding.dusk.clear/laptop-1440.webp 1440w",
    );
    expect(img).toHaveAttribute(
      "src",
      "/scene/home-office.desk.coding.dusk.clear/laptop-1440.webp",
    );
    const labels = screen.getAllByRole("img");
    expect(labels).toHaveLength(1);
    const alt = labels[0].getAttribute("aria-label") ?? "";
    expect(alt).toMatch(/navy tumbler/);
    expect(alt).not.toMatch(/speaker/i);
    expect(alt).not.toMatch(/city skyline/i);
    expect(alt).toMatch(/X-Wing diorama/);
  });
});
