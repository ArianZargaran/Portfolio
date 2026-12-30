/* Native keyboard events: Cypress 13's cy.type() does not move focus with Tab
   and may not activate a native button with Enter. Chromium's DevTools
   protocol sends the same key events as a real keyboard. */
type Key = "Tab" | "Enter" | "Escape";

const keys: Record<Key, number> = { Tab: 9, Enter: 13, Escape: 27 };

function press(key: Key, shift = false) {
  cy.window({ log: false }).then(async () => {
    const params = {
      key,
      code: key,
      windowsVirtualKeyCode: keys[key],
      nativeVirtualKeyCode: keys[key],
      modifiers: shift ? 8 : 0,
    };
    const send = (extra: Record<string, unknown>) =>
      Cypress.automation("remote:debugger:protocol", {
        command: "Input.dispatchKeyEvent",
        params: { ...params, ...extra },
      });
    await send(
      key === "Enter"
        ? { type: "keyDown", text: "\r", unmodifiedText: "\r" }
        : { type: "rawKeyDown" },
    );
    await send({ type: "keyUp" });
  });
}

const TOGGLE = 'button[aria-expanded][aria-label$=" menu"]';
const LINKS = [
  ["Home", "/"],
  ["About", "/about"],
  ["Resume", "/resume"],
  ["Work", "/work"],
  ["Case studies", "/case-studies"],
  ["Articles", "/articles"],
  ["Podcast", "/podcast"],
  ["Contact", "/contact"],
] as const;

interface MenuSample {
  background: string;
  navOpacity: number;
  coversViewport: boolean;
  displacement: number;
  opacity: number;
}
interface MenuRecorder {
  samples: MenuSample[];
  stop: () => void;
}
type RecordedWindow = Cypress.AUTWindow & { menuRecorder?: MenuRecorder };

function setMotion(reduced: boolean) {
  cy.then(() =>
    Cypress.automation("remote:debugger:protocol", {
      command: "Emulation.setEmulatedMedia",
      params: {
        features: [
          {
            name: "prefers-reduced-motion",
            value: reduced ? "reduce" : "no-preference",
          },
        ],
      },
    }),
  );
  cy.window().should((win) => {
    expect(win.matchMedia("(prefers-reduced-motion: reduce)").matches).to.eq(
      reduced,
    );
  });
}

function startRecording() {
  cy.window().then((window) => {
    const win = window as RecordedWindow;
    win.menuRecorder?.stop();
    const samples: MenuSample[] = [];
    let frame = 0;
    const sample = () => {
      const menu = win.document.querySelector<HTMLElement>("#main-menu");
      if (menu) {
        const style = win.getComputedStyle(menu);
        const r = menu.getBoundingClientRect();
        for (const item of Array.from(menu.querySelectorAll("li"))) {
          const s = win.getComputedStyle(item);
          const m = new DOMMatrixReadOnly(
            s.transform === "none" ? undefined : s.transform,
          );
          samples.push({
            background: style.backgroundColor,
            navOpacity: Number(style.opacity),
            coversViewport:
              r.left <= 0 &&
              r.top <= 0 &&
              // Fixed elements fill the layout viewport, excluding a classic scrollbar.
              r.right >= win.document.documentElement.clientWidth &&
              r.bottom >= win.innerHeight - 1,
            displacement: Math.hypot(m.m41, m.m42),
            opacity: Number(s.opacity),
          });
        }
      }
    };
    const tick = () => {
      sample();
      frame = win.requestAnimationFrame(tick);
    };
    const observer = new win.MutationObserver(sample);
    observer.observe(win.document.body, { childList: true });
    sample();
    frame = win.requestAnimationFrame(tick);
    win.menuRecorder = {
      samples,
      stop: () => {
        win.cancelAnimationFrame(frame);
        observer.disconnect();
      },
    };
  });
}

function finishRecording(reduced: boolean) {
  cy.get("#main-menu").should("not.exist");
  cy.get(TOGGLE).should("have.attr", "aria-expanded", "false");
  cy.document().should((doc) => {
    expect(doc.querySelectorAll("[inert]")).to.have.length(0);
  });
  cy.window().then((window) => {
    const recorder = (window as RecordedWindow).menuRecorder!;
    recorder.stop();
    expect(recorder.samples.length, "recorded menu frames").to.be.greaterThan(
      0,
    );
    for (const sample of recorder.samples) {
      if (sample.opacity > 0) {
        expect(sample.background).to.eq("rgb(27, 22, 34)");
      } else {
        expect(sample.background).to.match(
          /^rgba?\(27, 22, 34(?:, [\d.]+)?\)$/,
        );
      }
      expect(sample.navOpacity).to.eq(1);
      expect(sample.coversViewport, "menu covers viewport").to.eq(true);
    }
    const moved = recorder.samples.some((s) => s.displacement > 0.5);
    expect(moved, "menu tiles moved").to.eq(!reduced);
    expect(
      recorder.samples.some((s) => s.opacity > 0 && s.opacity < 1),
      "menu tiles faded",
    ).to.eq(true);
  });
}

function openWithKeyboard() {
  press("Tab");
  cy.focused().should("match", TOGGLE);
  press("Enter");
  cy.get(TOGGLE).should("have.attr", "aria-expanded", "true");
  cy.get("#main-menu").should("be.visible");
  cy.get("#main-menu li").should(($items) => {
    for (const item of Array.from($items)) {
      expect(getComputedStyle(item).opacity).to.eq("1");
    }
  });
}

describe("keyboard-accessible hamburger menu", () => {
  before(function () {
    if (Cypress.browser.family !== "chromium") {
      throw new Error(
        "This keyboard spec sends native keys through Chromium. Run it in Chrome, Edge or Electron.",
      );
    }
  });

  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    describe(w + "x" + h, () => {
      beforeEach(() => {
        cy.request("/").then(({ body }) => {
          const doc = new DOMParser().parseFromString(body, "text/html");
          const toggle = doc.querySelector(TOGGLE);
          expect(toggle?.tagName).to.eq("BUTTON");
          expect(toggle).to.have.attr("type", "button");
          expect(toggle).to.have.attr("aria-label", "Open menu");
          expect(toggle).to.have.attr("aria-expanded", "false");
        });
        cy.viewport(w, h);
        cy.visitAndCheck("/");
        cy.window().then((win) => {
          win.focus();
          (win.document.activeElement as HTMLElement | null)?.blur();
        });
      });

      it("opens with Tab and Enter, keeps focus inside, and closes with Escape", () => {
        cy.findByRole("button", { name: "Open menu" })
          .should("be.visible")
          .and("have.attr", "aria-expanded", "false");
        cy.get("#main-menu").should("not.exist");

        press("Tab");
        cy.focused()
          .should("match", TOGGLE)
          .and("have.attr", "aria-label", "Open menu")
          .and("have.attr", "aria-expanded", "false")
          .and("have.css", "outline-style", "solid");

        press("Enter");
        cy.findByRole("button", { name: "Close menu" }).should(
          "have.attr",
          "aria-expanded",
          "true",
        );
        cy.findByRole("navigation", { name: "Main menu" }).should("be.visible");
        cy.get(TOGGLE).should(($toggle) => {
          expect($toggle.attr("aria-controls")).to.eq("main-menu");
        });
        cy.get(".scene").should(($scene) => {
          expect($scene.closest("[inert]")).to.have.length(1);
        });

        for (const [label, href] of LINKS) {
          press("Tab");
          cy.focused()
            .should("have.attr", "href", href)
            .find("h2")
            .should("have.text", label);
        }

        const credits = [
          "https://open-meteo.com/",
          "https://creativecommons.org/licenses/by/4.0/",
          "https://www.geonames.org/",
        ];
        if (w >= 1025) {
          for (const href of credits) {
            press("Tab");
            cy.focused().should("have.attr", "href", href);
          }
        } else {
          cy.get("#main-menu [data-menu-credit]").should("not.be.visible");
        }

        press("Tab");
        cy.focused().should("match", TOGGLE);
        press("Tab", true);
        cy.focused().should(
          "have.attr",
          "href",
          w >= 1025 ? credits[credits.length - 1] : "/contact",
        );
        if (w >= 1025) {
          press("Tab", true);
          press("Tab", true);
          cy.focused().should("have.attr", "href", credits[0]);
          press("Tab", true);
          cy.focused().should("have.attr", "href", "/contact");
        }

        press("Escape");
        cy.get("#main-menu").should("not.exist");
        cy.focused()
          .should("match", TOGGLE)
          .and("have.attr", "aria-label", "Open menu")
          .and("have.attr", "aria-expanded", "false");
        cy.get(".scene").should(($scene) => {
          expect($scene.closest("[inert]")).to.have.length(0);
        });

        // Enter on the toggle closes an open menu as well.
        press("Enter");
        cy.get(TOGGLE).should("have.attr", "aria-expanded", "true");
        cy.get("#main-menu").should("be.visible");
        press("Enter");
        cy.get(TOGGLE)
          .should("have.attr", "aria-expanded", "false")
          .and("be.focused");
        cy.get("#main-menu").should("not.exist");
        cy.document().should((doc) => {
          expect(doc.querySelectorAll("[inert]")).to.have.length(0);
        });
      });

      it("closes over an opaque background while navigating to another page", () => {
        setMotion(false);
        openWithKeyboard();
        press("Tab"); // Home
        press("Tab"); // About
        press("Tab"); // Resume
        cy.focused().should("have.attr", "href", "/resume");
        startRecording();
        press("Enter");
        cy.location("pathname").should("eq", "/resume");
        finishRecording(false);
        cy.findByRole("heading", { level: 1, name: "Resume" }).should(
          "be.visible",
        );
      });

      it("fades without moving when reduced motion is enabled", () => {
        setMotion(true);
        startRecording();
        openWithKeyboard();
        press("Tab");
        press("Tab");
        press("Tab");
        press("Tab");
        cy.focused().should("have.attr", "href", "/work");
        press("Enter");
        cy.location("pathname").should("eq", "/work");
        finishRecording(true);
      });

      it("uses reduced motion if it is enabled while the menu is open", () => {
        setMotion(false);
        openWithKeyboard();
        setMotion(true);
        startRecording();
        press("Escape");
        finishRecording(true);
        cy.focused().should("match", TOGGLE);
      });

      afterEach(() => {
        cy.then(() =>
          Cypress.automation("remote:debugger:protocol", {
            command: "Emulation.setEmulatedMedia",
            params: { features: [] },
          }),
        );
      });
    });
  }
});
