import { DEFAULT_FEATURES } from "~/features";

import { MAIN_MENU_OPTIONS, menuOptionsFor } from "./main-menu-options";

const hrefs = (o: { href: string }[]) => o.map((x) => x.href);

describe("menuOptionsFor", () => {
  it("hides the Skills entry when the flag is off", () => {
    expect(
      hrefs(menuOptionsFor({ ...DEFAULT_FEATURES, skillsChat: false })),
    ).toEqual([
      "/",
      "/about",
      "/resume",
      "/work",
      "/case-studies",
      "/articles",
      "/podcast",
      "/contact",
    ]);
  });
  it("lists Articles between Work and Contact, linking to /articles", () => {
    const articles = MAIN_MENU_OPTIONS.find((o) => o.option === "Articles");
    expect(articles?.href).toBe("/articles");
    expect(articles?.theme).toBe("blog");
    const names = MAIN_MENU_OPTIONS.map((o) => o.option);
    expect(names.indexOf("Work")).toBeLessThan(names.indexOf("Articles"));
    expect(names.indexOf("Articles")).toBeLessThan(names.indexOf("Contact"));
  });
  it("shows it when the flag is on", () => {
    expect(
      hrefs(menuOptionsFor({ ...DEFAULT_FEATURES, skillsChat: true })),
    ).toEqual(hrefs(MAIN_MENU_OPTIONS));
  });
});
describe("menu order", () => {
  it("keeps Ari's existing order with the added pages", () => {
    const enabled = menuOptionsFor({ ...DEFAULT_FEATURES, skillsChat: false });
    expect(
      enabled
        .filter((o) =>
          ["/", "/about", "/work", "/articles", "/contact"].includes(o.href),
        )
        .map((o) => o.option),
    ).toEqual(["Home", "About", "Work", "Articles", "Contact"]);
  });
});
