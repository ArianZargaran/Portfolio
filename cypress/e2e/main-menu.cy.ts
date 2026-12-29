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

        press("Tab");
        cy.focused().should("match", TOGGLE);
        press("Tab", true);
        cy.focused().should("have.attr", "href", "/contact");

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
      });
    });
  }
});
