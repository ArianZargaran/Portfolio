/* Time of day (Ari cards t1046s5717, t1051s5818 / t1051s5828): the hero
   follows the server-resolved pack. The run logs the Cypress runner's
   Chicago time (not the server's: e2e may pin the server Date; see
   scripts/e2e/), the phase /api/scene-state reports, and the pack the
   server rendered. The shown pack must equal that phase.

   - When the server shows the DUSK pack, every field is compared to the
     fixture hero-tod-interim.json. Its server markup and stills were
     recorded from the production build of 40c0ef3; its laptop clip data is
     unchanged from the earlier hero-tod-f957824.json. Re-record with
     CYPRESS_HERO_TOD_RECORD=1.
   - At any other phase the laptop shows that phase's desk pack
     (public/scene/home-office.desk.coding.<phase>.clear/, the v4 still) and
     plays that phase's own clips (v4 render, t1121u): the player is mounted
     on the phase and fetched exactly one clip, the phase's typing loop, at
     the size recorded for the phase in hero-media.build.json (hero-phases.cy.ts
     goes on to the reactions). Tablet and mobile (interim view, Ari Dec 29
     2026) show the same phase's V12 still, uncropped, above the list of all
     7 pages; the markup equals the fixture with only the still and its alt
     swapped.

   Per viewport: the server-rendered scene markup, the stills and clips the
   browser fetched (hashed names, so the bytes are the same files), the
   hero's per-visit byte count, no extra document/data requests, and no
   hydration error.

   Note: under Cypress a visit can also fetch the still of another
   breakpoint (the AUT iframe can start at the previous size; seen on
   f957824 too), so image requests are checked as "the shown still plus
   only other stills". A Playwright Chromium/WebKit load at 390 and 820 px
   fetches the same phase's V12 still and shows no desktop hotspots. */

interface View {
  still: string;
  images: string[];
  clips: string[];
  other: string[];
  hero: string | null;
  bytes: string | null;
}
interface Snapshot {
  ssr: Record<string, string>;
  views: Record<string, View>;
}

const RECORD = !!Cypress.expose("HERO_TOD_RECORD");
const FIXTURE = "cypress/fixtures/hero-tod-interim.json";
const VIEWS = {
  laptop: [1440, 900],
  tablet: [820, 1180],
  mobile: [390, 844],
} as const;
const snap: Snapshot = { ssr: {}, views: {} };
/** The phase of the laptop still the server rendered ("dusk" = dusk pack). */
let shownPhase = "";
/** The time /api/scene-state reported for this run (the server's slot). */
let apiTime = "";
/** Laptop still directory per phase (the dusk pack's is the f957824 one). */
const STILL_DIR =
  /\/scene\/home-office\.desk\.coding\.([a-z-]+)\.clear\/laptop-1440\.webp/;
const base = (u: string) => u.split("?")[0].split("/").pop()!;
const HYDRATION = /Minified React error #(418|423|425)|hydrat|did not match/i;

const chicagoNow = () =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());

describe("hero time of day: the current phase's pack (dusk = identical to the interim-view fixture)", () => {
  before(() => {
    cy.request("/api/scene-state").then((res) => {
      apiTime = res.body.time as string;
      cy.task(
        "log",
        `hero-tod: runner clock ${chicagoNow()} CT; /api/scene-state time ${apiTime}`,
      );
    });
  });

  it("server-rendered scene markup: home and a deep link", () => {
    for (const url of ["/", "/resume"])
      cy.request(url).then((res) => {
        const doc = new DOMParser().parseFromString(res.body, "text/html");
        const scene = doc.querySelector(".scene");
        expect(scene !== null, `${url} has .scene`).to.eq(true);
        snap.ssr[url] = scene!.outerHTML;
        const m = STILL_DIR.exec(scene!.outerHTML);
        expect(m, `${url} renders a desk.coding laptop still`).to.not.eq(null);
        if (url === "/") {
          shownPhase = m![1];
          // Desk-coding default or desk fallback: the visible pack's phase
          // is the slot, not necessarily the resolved scene (kitchen/couch).
          expect(shownPhase, "shown pack matches /api/scene-state time").to.eq(
            apiTime,
          );
        } else
          expect(m![1], "the deep link shows the same pack").to.eq(shownPhase);
      });
    cy.then(() =>
      cy.task("log", `hero-tod: server rendered the ${shownPhase} pack`),
    );
  });

  for (const [name, [w, h]] of Object.entries(VIEWS))
    it(`${name} ${w}x${h}: same still, same media, no hydration error`, () => {
      const clips: string[] = [];
      cy.intercept({ method: "GET", url: /\.mp4($|\?)/ }, (req) => {
        clips.push(base(req.url));
        req.continue();
      });
      cy.viewport(w, h);
      cy.visit("/", {
        onBeforeLoad(win) {
          win.localStorage.clear();
          Object.defineProperty(win.navigator, "connection", {
            configurable: true,
            get: () => ({ effectiveType: "4g" }),
          });
          cy.spy(win.console, "error").as("consoleError");
          // Cypress injects a document.domain <script> (plus a space) at
          // the top of <head>, which alone makes React's whole-document
          // hydration report #418, on f957824 too. onBeforeLoad runs from
          // inside that script, so drop it (it has already run) before the
          // app hydrates: a #418 here is then a real mismatch.
          const injected = win.document.currentScript;
          if (injected && /parent\.Cypress/.test(injected.textContent ?? "")) {
            const before = injected.previousSibling;
            if (before?.nodeType === 3 && !before.textContent?.trim())
              before.remove();
            injected.remove();
          }
        },
      });
      cy.get(".scene-still_img").should(($img) => {
        const img = $img[0] as HTMLImageElement;
        expect(img.complete && img.currentSrc).to.be.ok;
      });
      if (name === "laptop") {
        // Every phase plays now: wait for its player (dusk or not).
        cy.get(".hero[data-state=live][data-reactions=ready]", {
          timeout: 20_000,
        }).should("have.attr", "data-phase", shownPhase); // the player runs this phase's pack
        cy.get(".scene_hits--laptop").should("be.visible");
        cy.get(".scene_mobile-nav").should("not.be.visible");
      } else {
        cy.get("picture.scene-still_picture source").should("not.exist");
        cy.get(".scene_hits--laptop").should("not.be.visible");
        cy.get(".scene-still_alt--laptop")
          .should("be.visible")
          .and("have.attr", "aria-label")
          .and("match", /^Painted scene .*: in his home office/);
        cy.get(".scene-still_img").should(($img) => {
          const r = $img[0].getBoundingClientRect();
          expect(r.width / r.height, "uncropped 16:10 still").to.be.closeTo(
            1440 / 900,
            0.01,
          );
        });
        cy.get('nav.scene_mobile-nav[aria-label="Pages"]').should("be.visible");
        cy.get(".scene_mobile-nav a.scene_mobile-link")
          .should("have.length", 7)
          .then(($a) => {
            expect(
              [...$a].map((a) => a.getAttribute("href")),
              "all 7 interim pages",
            ).to.deep.eq([
              "/about",
              "/resume",
              "/work",
              "/case-studies",
              "/articles",
              "/podcast",
              "/contact",
            ]);
          });
      }
      // Every viewport shows the pack the server rendered.
      cy.get(".scene-still_img").should(($img) => {
        expect(($img[0] as HTMLImageElement).currentSrc).to.contain(
          `/scene/home-office.desk.coding.${shownPhase}.clear/laptop-`,
        );
      });
      // eslint-disable-next-line cypress/no-unnecessary-waiting -- a quiet window: nothing else may be requested
      cy.wait(1500);
      cy.window().then((win) => {
        const own = win.performance
          .getEntriesByType("resource")
          .map((e) => e.name)
          .filter((n) => n.startsWith(win.location.origin));
        const hero = win.document.querySelector(".hero");
        snap.views[name] = {
          still: base(
            (win.document.querySelector(".scene-still_img") as HTMLImageElement)
              .currentSrc,
          ),
          images: own
            .filter((n) => /\.(webp|png|jpe?g|avif)/.test(n))
            .map(base),
          clips: [...clips],
          // Anything that is not a static asset: data loaders, APIs.
          other: own
            .filter(
              (n) =>
                !/\/assets\/|\.(webp|png|jpe?g|avif|mp4|woff2?|svg|ico)(\?|$)/.test(
                  n,
                ),
            )
            .map((n) =>
              // The route manifest URL carries the build version.
              n
                .slice(win.location.origin.length)
                .replace(/([?&]version=)[\w-]+/, "$1<build>"),
            ),
          hero: hero?.getAttribute("data-state") ?? null,
          bytes: hero?.getAttribute("data-bytes") ?? null,
        };
      });
      cy.get("@consoleError").then((spy) => {
        const calls = (spy as unknown as sinon.SinonSpy).getCalls();
        expect(
          calls.map((c) => String(c.args[0])).filter((m) => HYDRATION.test(m)),
        ).to.deep.eq([]);
      });
    });

  it(
    RECORD
      ? "records the interim-view fixture"
      : "matches the interim-view fixture",
    () => {
      if (RECORD) {
        cy.writeFile(FIXTURE, snap);
        return;
      }
      cy.readFile<Snapshot>(FIXTURE).then((was) => {
        // Content-page scenes are above the fold and now load with priority.
        // Keep the saved fixture intact, including the byte-identical home.
        for (const url of Object.keys(was.ssr)) {
          if (url !== "/") {
            was.ssr[url] = was.ssr[url].replace(
              'loading="lazy" fetchpriority="auto"',
              'loading="eager" fetchpriority="high"',
            );
          }
        }
        const STILLS = /^laptop-(960|1440)\.webp$/;
        if (shownPhase !== "dusk") {
          // A desk pack: same markup with only the laptop still directory
          // and its alt swapped; the player runs on this phase's clips on
          // laptop; tablet and mobile show the same phase's still in the interim
          // layout recorded at dusk.
          const swap = (html: string) =>
            html
              .split("/scene/home-office.desk.coding.dusk.clear/")
              .join(`/scene/home-office.desk.coding.${shownPhase}.clear/`)
              .replace(
                /aria-label="Painted scene at dusk: in his[^"]*"/,
                "ALT",
              );
          const dropAlt = (html: string) =>
            html.replace(
              /aria-label="Painted scene [^"]*: in his[^"]*"/,
              "ALT",
            );
          for (const url of Object.keys(was.ssr))
            expect(dropAlt(snap.ssr[url]), url).to.eq(swap(was.ssr[url]));
          const laptop = snap.views.laptop;
          expect(laptop.still).to.match(/^laptop-(960|1440)\.webp$/);
          expect(laptop.clips, "only the typing loop, at first").to.have.length(
            1,
          );
          expect(laptop.clips[0]).to.match(/^typing\.(av1|h264)-/);
          expect(laptop.hero, "the phase's player is live").to.eq("live");

          // The loop is the phase's own file: its size on the wire is the
          // one recorded for this phase, and the hero charged exactly that.
          const codec = /^typing\.(av1|h264)-/.exec(laptop.clips[0])![1];
          cy.readFile<{
            phases: Record<
              string,
              { clips: Record<string, { bytes: number }> }
            >;
          }>("scripts/hero/hero-media.build.json").then((m) => {
            expect(Number(laptop.bytes)).to.eq(
              m.phases[shownPhase].clips["typing." + codec + ".mp4"].bytes,
            );
          });
          for (const i of laptop.images) expect(i).to.match(STILLS);
          for (const name of ["tablet", "mobile"]) {
            const { images, ...now } = snap.views[name];
            const { images: _was, ...then } = was.views[name];
            expect(now, name).to.deep.eq(then);
            expect(images, name).to.include(now.still);
            for (const i of images) expect(i, name).to.match(STILLS);
          }
          for (const v of Object.keys(VIEWS))
            for (const o of snap.views[v].other)
              expect(o, v).to.match(/^\/__manifest\?paths=/);
          return;
        }
        expect(snap.ssr).to.deep.eq(was.ssr);
        // `images` is compared as "the shown still + only other stills":
        // the AUT iframe sometimes starts at the previous viewport and the
        // browser fetches that breakpoint's still too (see the note above).
        for (const name of Object.keys(VIEWS)) {
          const { images, ...now } = snap.views[name];
          const { images: _was, ...then } = was.views[name];
          expect(now, name).to.deep.eq(then);
          expect(images, name).to.include(now.still);
          for (const i of [...images, ..._was])
            expect(i, name).to.match(STILLS);
        }
        // What the fixture pins, so a re-record can't silently drift.
        expect(was.views.laptop.still).to.match(/^laptop-(960|1440)\.webp$/);
        expect(was.views.laptop.clips).to.have.length(1);
        expect(was.views.laptop.clips[0]).to.match(/^typing\.(av1|h264)-/);
        expect(Number(was.views.laptop.bytes)).to.be.within(1, 768_000);
        for (const v of ["tablet", "mobile"]) {
          expect(was.views[v].still).to.match(/^laptop-(960|1440)\.webp$/);
          expect(was.views[v].clips).to.deep.eq([]);
          expect(was.views[v].hero).to.eq(null);
        }
        // Only React Router's lazy route-manifest lookup for the hotspot
        // links: no .data loader request, no /api/scene-state.
        for (const v of Object.keys(VIEWS))
          for (const o of was.views[v].other)
            expect(o, v).to.match(/^\/__manifest\?paths=/);
      });
    },
  );
});
