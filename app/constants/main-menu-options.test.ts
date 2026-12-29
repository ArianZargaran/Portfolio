import { DEFAULT_FEATURES } from "~/features";

import { MAIN_MENU_OPTIONS, menuOptionsFor } from "./main-menu-options";

const hrefs = (o: { href: string }[]) => o.map((x) => x.href);

describe("menuOptionsFor", () => {
  it("hides the Skills entry when the flag is off", () => {
    expect(
      hrefs(menuOptionsFor({ ...DEFAULT_FEATURES, skillsChat: false })),
    ).toEqual(["/", "/about", "/work", "/articles", "/contact"]);
  });
  it("lists Articles between Work and Contact, linking to /articles", () => {
    const articles = MAIN_MENU_OPTIONS.find((o) => o.option === "Articles");
    expect(articles?.href).toBe("/articles");
    expect(articles?.theme).toBe("blog");
    const names = MAIN_MENU_OPTIONS.map((o) => o.option);
    expect(names.indexOf("Articles")).toBe(names.indexOf("Work") + 1);
  });
  it("shows it when the flag is on", () => {
    expect(
      hrefs(menuOptionsFor({ ...DEFAULT_FEATURES, skillsChat: true })),
    ).toEqual(hrefs(MAIN_MENU_OPTIONS));
  });
});
