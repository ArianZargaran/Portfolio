// Lighthouse CI. Mobile emulation (default), 3 runs per URL, results kept as
// local files / workflow artifacts only (no public upload).
// Regression budgets use the median of 3 mobile runs measured on 2026-12-29
// with LHCI 0.18.0 (Lighthouse 13). LHCI 0.15.1 reported NO_LCP on /work.
// Keep in sync with scripts/ci/routes.mjs.
const PAGE_ROUTES = [
  "/",
  "/work",
  "/about",
  "/contact",
  "/resume",
  "/articles",
  "/podcast",
  "/case-studies",
  "/case-studies/brandkit",
  "/case-studies/marshal",
  "/case-studies/murmuration",
  // Secondary case studies linked from the index and Work details.
  "/case-studies/ai-design-to-code",
  "/case-studies/ask-nova",
  "/case-studies/brandkit/architecture",
  "/case-studies/brandkit/naming-convention",
  "/case-studies/brandkit/theming",
  "/case-studies/content-modeling",
  "/case-studies/motion-spec-sheet",
  // Work cards open these detail URLs. /work/live-on-this-site is paused.
  "/work/webby-honoree",
  "/work/ai-x-design",
  "/work/shipping-under-pressure",
  "/work/motion",
  "/work/design-systems",
  "/work/eval-found-four-bugs",
  "/work/design-system-leadership",
  "/work/honest-failure",
  "/work/architecture-judgment",
  "/work/quality-origins",
  "/work/end-to-end-product",
  "/work/giving-back",
];
const BASE = process.env.BASE_URL ?? "http://localhost:3000";

// Enforced median regression budgets. The launch targets below remain as
// warnings for pages that still miss them.
const WORK_DETAIL = { performance: 0.85, lcp: 4000, tbt: 300, bytes: 850000 };
const SPECIAL = {
  "/work": { performance: 0.88, lcp: 3200, tbt: 300, bytes: 700000 },
  ...Object.fromEntries(
    PAGE_ROUTES.filter((route) => route.startsWith("/work/")).map((route) => [
      route,
      WORK_DETAIL,
    ]),
  ),
  "/about": { performance: 0.9, lcp: 3200, tbt: 300, bytes: 1500000 },
  "/case-studies/marshal": {
    performance: 0.88,
    lcp: 3300,
    tbt: 300,
    bytes: 350000,
  },
  "/case-studies/murmuration": {
    performance: 0.8,
    lcp: 4600,
    tbt: 300,
    bytes: 650000,
  },
  "/case-studies/motion-spec-sheet": {
    performance: 0.87,
    lcp: 3600,
    tbt: 300,
    bytes: 400000,
  },
};
const DEFAULT = { performance: 0.87, lcp: 3000, tbt: 300, bytes: 400000 };

module.exports = {
  ci: {
    collect: {
      url: PAGE_ROUTES.map((r) => BASE + r),
      numberOfRuns: 3,
      settings: {
        chromeFlags: "--no-sandbox --headless=new",
      },
    },
    assert: {
      assertMatrix: [
        {
          aggregationMethod: "median",
          assertions: {
            "categories:accessibility": ["error", { minScore: 0.9 }],
            "categories:best-practices": ["error", { minScore: 0.9 }],
            "categories:seo": ["error", { minScore: 0.9 }],
            "cumulative-layout-shift": ["error", { maxNumericValue: 0.1 }],
          },
        },
        ...PAGE_ROUTES.map((route) => {
          const b = SPECIAL[route] ?? DEFAULT;
          return {
            matchingUrlPattern:
              "^https?://[^/]+" + (route === "/" ? "/" : route + "/?") + "$",
            aggregationMethod: "median",
            assertions: {
              "categories:performance": ["error", { minScore: b.performance }],
              "largest-contentful-paint": ["error", { maxNumericValue: b.lcp }],
              "total-blocking-time": ["error", { maxNumericValue: b.tbt }],
              "total-byte-weight": ["error", { maxNumericValue: b.bytes }],
            },
          };
        }),
        {
          aggregationMethod: "median",
          assertions: {
            // Launch targets: keep reporting the gap on pages below them.
            "categories:performance": ["warn", { minScore: 0.8 }],
            "largest-contentful-paint": ["warn", { maxNumericValue: 2500 }],
            "total-blocking-time": ["warn", { maxNumericValue: 300 }],
          },
        },
      ],
    },
    upload: { target: "filesystem", outputDir: ".lighthouseci/reports" },
  },
};
