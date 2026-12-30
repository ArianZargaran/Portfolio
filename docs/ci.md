# CI and quality gates

Status: updated 2026-12-29 to match the workflows on `feat/hero-actions-s1b-t2-s5`.
The current launch gates have been validated locally; an independent review
also ran their steps in clean checkouts on Node 20 and 22. Their first run on
GitHub-hosted runners has not been verified here.

## Workflows (`.github/workflows/`)

| File                     | Trigger                                                      | What it does                                                                                                                                                                                    | Fails on                                                                                                                             |
| ------------------------ | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `ci.yml` | push `main`/`redesign`/`feat/**`, PRs, manual | Node 20 + 22: `npm ci`, locked-asset verification and lock tests, lint, typecheck, unit tests (incl. contract + no-phone tests; installs `poppler-utils`), build, bundle and media budgets | any step |
| `codeql.yml`             | push, PRs, weekly Mon                                        | CodeQL `javascript-typescript`, `security-extended` queries                                                                                                                                     | code-scanning alerts (configure severity in repo settings)                                                                           |
| `audit.yml`              | lockfile changes, daily, manual                              | `npm audit --omit=dev --audit-level=high`; full audit report-only; `npm audit signatures`; on PRs `dependency-review-action`                                                                    | high/critical in production deps; bad signatures; new high-severity deps in a PR                                                     |
| `quality.yml` | push `main`/`redesign`/`feat/**`, PRs, manual | Builds once (`BUNDLE_REPORT=1`) and checks budgets and locked assets; then runs CSP, axe, Lighthouse CI and Cypress against `npm run start:e2e` (pinned-clock production preview) | budget exceeded; locked asset changed; CSP missing/weak or any browser CSP violation; new serious/critical axe violation; Lighthouse error-level assertion; Cypress failure |
| `uptime.yml`             | every 30 min; link check daily 13:17 UTC (~08:17 CT); manual | GET the live site routes (status + latency); `lychee` link check of the main pages; opens one tracking issue per kind (`uptime-alert`, `broken-links`), comments on repeats, closes on recovery | non-2xx/3xx or broken links                                                                                                          |
| `.github/dependabot.yml` | weekly Mon 07:00 CT                                          | npm + Actions updates, grouped (react-router, testing, lint, actions); framework/React majors ignored                                                                                           | n/a                                                                                                                                  |

Notes:

- `uptime.yml` is the only workflow that touches production, and only with read-only GETs. GitHub runs schedules from the **default branch only**, so it does nothing until it reaches `main`.
- No workflow deploys. Vercel deploys are configured in Vercel, not here.
- Permissions are least-privilege per workflow (`contents: read`; `security-events: write` for CodeQL; `issues: write` for uptime only).

## Launch gates (December 29, 2026)

`ci.yml` and `quality.yml` run on all pull requests, on pushes to `main`,
`redesign` and `feat/**`, and manually. These standard GitHub-hosted runners
are free for this public repository.

- `ci.yml`: repo-local locked-asset check and its tests, lint, typecheck,
  Vitest, build, bundle and media budgets.
- `quality.yml`: build, budgets, locked assets, CSP, axe via Playwright,
  Lighthouse CI on all 30 routes, and Cypress in Chrome against the production
  build.
- `npm run check:locks`: verifies `scripts/hero/public-locks.json` using only
  repository files. After an approved asset change, regenerate it with
  `python3 scripts/hero/generate_public_locks.py`, which first runs the
  external lock verification.
- Cypress uses clear weather (`HERO_WEATHER_PIN=clear`) for deterministic
  results. Set another supported weather on the pinned server to test it.
- Lighthouse CI 0.18.0 enforces median regression budgets and warns when a page
  misses the stricter launch targets. See `lighthouserc.cjs`.
- `scripts/ci/a11y-baseline.json` no longer excuses any accessibility issue.
- Calendar configuration is documented in [calendar-env.md](calendar-env.md).

Branch protection requiring these checks on `main` is a separate GitHub
repository setting and is not configured by these workflow files.

## Scripts (`scripts/ci/`, also as npm scripts)

| npm script     | Script             | Notes                                                                                                                                                                                                                                                                                |
| -------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `check:bundle` | `check-bundle.mjs` | gzip sizes from `build/client/assets`; initial JS = `entry.client` + `root` and their static imports (React Router manifest from a plain `npm run build`; uses the Vite manifest instead when built with `BUNDLE_REPORT=1`). Budgets in `bundle-budgets.json`.                       |
| `check:csp`    | `check-csp.mjs`    | Per route: CSP present, nonce in `script-src`, no `unsafe-inline`/`unsafe-eval` for scripts, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `nosniff`; every `<script>` carries the nonce; then Chromium loads each route and fails on any CSP console violation. |
| `check:a11y`   | `a11y.mjs`         | `@axe-core/playwright`, WCAG 2.0/2.1 A+AA, desktop 1440x900 and mobile 390x844, reduced motion. Fails on serious/critical violations not in `a11y-baseline.json`; prints baseline entries that are now fixed.                                                                        |
| `lhci` | `lighthouserc.cjs` | Mobile, 3 runs on each of the 30 routes. Errors (median): accessibility, best practices and SEO ≥ 0.9, CLS ≤ 0.1, plus per-route performance, LCP, TBT and transfer-size budgets. Additional warnings for launch targets: performance ≥ 0.8, LCP ≤ 2.5 s, TBT ≤ 300 ms. Reports to `.lighthouseci/` (no public upload). |

CSP and axe read their routes from `scripts/ci/routes.mjs`; Lighthouse has the
same list in `lighthouserc.cjs`. When adding a page, update both files:
`app/ci-routes.test.ts` checks that they match and include the Work details and
their linked case studies. The 30 routes comprise 11 main pages, 7 secondary
case studies and 12 Work detail pages. Redirects are excluded. `/skills` is
excluded while `FEATURE_SKILLS_CHAT` is off (it redirects to `/resume`, or
returns 404 if `/resume` does not exist), as is the paused
`/work/live-on-this-site` detail page.

## Run locally

```bash
npm run build && npm run check:bundle
PORT=3123 HERO_WEATHER_PIN=clear npm run start:e2e &   # pinned production preview

export BASE_URL=http://localhost:3123
npm run check:csp && npm run check:a11y
CHROME_PATH=$(ls -d ~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome | head -1) npm run lhci
npm run check:locks
PORT=8811 HERO_WEATHER_PIN=clear npx start-server-and-test start:e2e \
  http://localhost:8811/healthcheck "npx cypress run --browser chrome"
actionlint                                 # lint the workflow files
```

## Historical local validation results (2026-10-13)

These results describe the earlier eight-route and four-route checks. They are
kept for history; the current routes and thresholds are defined above.

- `actionlint` 1.7.x: all workflows clean. `dependabot.yml` parses.
- Bundle (gzip): initial JS 132.3 kB / 150; total JS 204.2 kB / 240; CSS 19.6 kB / 25; largest chunk 44.4 kB / 55. Pass.
- CSP: 8 routes pass, zero browser violations.
- axe: pass with baseline. Fixed `link-name` (icon-only social links, /about home link). Baselined: `color-contrast` on `/`, `/work`, `/about`, `/contact`, both diagrams; `link-in-text-block` and `scrollable-region-focusable` on the marshal diagram.
- Lighthouse (simulated mobile, local preview): a11y 0.95, best practices 0.96-1, SEO 1, CLS ≤ 0.01 on all four routes (pass). Performance / LCP: `/` 0.80 / 4.7 s, `/work` 0.75 / 6.1 s, `/about` 0.72 / 10.9 s, `/contact` 0.92 / 3.0 s (warnings).
- `npm audit --omit=dev --audit-level=high`: 0 vulnerabilities, after moving `@vercel/react-router` (build-time only) to devDependencies; its tree (`ts-morph` → `fast-glob` → `micromatch` → `braces`, and `ajv`) still has 7 high + 1 moderate advisories, build-time only, no upstream fix yet. `npm audit signatures`: passes with npm 10 (CI's Node 22); npm 9 fails with an expired-key error (npm bug).
- Not run locally: CodeQL, dependency-review, uptime (needs GitHub).

## Follow-ups

- Verify the first GitHub Actions run after pushing, and require the checks
  with branch protection on `main`.
- Set the calendar variable described in [calendar-env.md](calendar-env.md)
  for calendar-driven scenes.
- Add a three.js lazy-chunk budget at M4 (initial JS budget must not grow).
- Self-host Google Fonts (drops two CSP hosts, helps LCP).
