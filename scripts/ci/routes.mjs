// Routes every quality check (CSP, axe, Lighthouse, uptime) runs against.
// Keep in sync with app/routes; redirects and resource routes are excluded.
export const PAGE_ROUTES = [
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
export const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
