import "@testing-library/cypress/add-commands";
import { registerCommands } from "./commands";

registerCommands();

Cypress.on("uncaught:exception", (err) => {
  // Cypress and React Hydrating the document don't get along
  // for some unknown reason. Hopefully we figure out why eventually
  // so we can remove this.
  if (
    /hydrat/i.test(err.message) ||
    /Minified React error #418/.test(err.message) ||
    /Minified React error #423/.test(err.message)
  ) {
    return false;
  }
});

// Headless Chrome can stop producing animation frames in Cypress's iframe.
// Keep the tested page active so video, menu and notebook animations render.
beforeEach(() => {
  if (Cypress.browser.family === "chromium" && Cypress.browser.isHeadless) {
    cy.then(() =>
      Cypress.automation("remote:debugger:protocol", {
        command: "Page.bringToFront",
      }),
    );
  }
});
Cypress.on("window:load", () => {
  if (Cypress.browser.family === "chromium" && Cypress.browser.isHeadless) {
    void Cypress.automation("remote:debugger:protocol", {
      command: "Emulation.setFocusEmulationEnabled",
      params: { enabled: true },
    });
  }
});
