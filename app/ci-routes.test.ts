import { readFileSync } from "node:fs";
import path from "node:path";

import { ALL_WORK_CARDS, visibleWorkRows } from "~/constants/work-cards";

function readRoutes(file: string): string[] {
  const source = readFileSync(path.join(process.cwd(), file), "utf8");
  const list = source.match(/PAGE_ROUTES = \[([\s\S]*?)\n\];/);
  if (!list) throw new Error("No PAGE_ROUTES in " + file);
  return [...list[1].matchAll(/"(\/[^"]*)"/g)].map((m) => m[1]);
}

describe("CI quality-check routes", () => {
  it("audits the same pages with axe and Lighthouse, including every visible Work detail", () => {
    const routes = readRoutes("scripts/ci/routes.mjs");
    expect(routes.length).toBeGreaterThan(0);
    expect(readRoutes("lighthouserc.cjs")).toEqual(routes);
    expect(new Set(routes).size).toBe(routes.length);
    for (const card of visibleWorkRows(false).flat()) {
      expect(routes).toContain("/work/" + card.slug);
    }
    for (const card of ALL_WORK_CARDS) {
      const content = JSON.stringify(card);
      for (const match of content.matchAll(
        /"href":"(\/case-studies\/[^"#?]+)"/g,
      )) {
        expect(routes).toContain(match[1]);
      }
    }
  });
});
