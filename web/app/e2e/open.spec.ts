// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { cspViolations, expectNoAxeViolations } from "./helpers.ts";
import { expect, test } from "./test.ts";

test.describe("Open a project", () => {
  test("shows the open screen, and axe finds nothing", async ({ page }) => {
    await page.goto("./");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Starboard");
    await expect(page.getByRole("button", { name: "Open Example Project" })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test("the dark theme passes axe too", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("./");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test("a drag over the page's children keeps the drop highlight until it leaves the page", async ({ page }) => {
    await page.goto("./");
    const main = page.locator("main.start");
    const heading = page.getByRole("heading", { level: 1 });
    await main.dispatchEvent("dragenter");
    await main.dispatchEvent("dragover");
    await expect(main).toHaveClass(/start--dragging/);
    // Moving onto a child: the child's dragenter comes before main's dragleave.
    await heading.dispatchEvent("dragenter");
    await main.dispatchEvent("dragleave");
    await expect(main).toHaveClass(/start--dragging/);
    await heading.dispatchEvent("dragleave"); // and off the page
    await expect(main).not.toHaveClass(/start--dragging/);
  });

  test("offers editing in place only where showDirectoryPicker exists", async ({ page, browserName }) => {
    await page.goto("./");
    const inPlace = page.getByRole("button", { name: "Open Folder…" });
    const viewOnly = page.getByRole("button", { name: "Open Folder (View Only)…" });
    if (browserName === "chromium") {
      await expect(inPlace).toBeVisible();
      await expect(viewOnly).toHaveCount(0);
    } else {
      await expect(viewOnly).toBeVisible();
      await expect(inPlace).toHaveCount(0);
    }
  });

  test("the capability copy follows feature detection, not the user agent", async ({ page }) => {
    await page.addInitScript(() => {
      // As a Chromium without the API (or a policy that removed it) would be.
      delete (window as unknown as Record<string, unknown>)["showDirectoryPicker"];
    });
    await page.goto("./");
    await expect(page.getByRole("button", { name: "Open Folder (View Only)…" })).toBeVisible();
    await expect(page.getByText("This browser opens projects view only")).toBeVisible();
  });

  test("Open Example Project opens travel-app with 0 errors, under the CSP", async ({ page }) => {
    const csp = cspViolations(page);
    await page.goto("./");
    await page.getByRole("button", { name: "Open Example Project" }).click();
    await expect(page).toHaveURL(/#\/gallery$/);
    await expect(page.getByRole("banner")).toContainText("travel-app");
    await expect(page.getByRole("navigation", { name: "Project" }).getByRole("link", { name: "Gallery" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("link", { name: /0 errors, 0 warnings/ })).toBeVisible({ timeout: 30_000 });
    await expectNoAxeViolations(page);
    await page.getByRole("navigation", { name: "Project" }).getByRole("link", { name: "Screens" }).click();
    await expect(page.getByRole("complementary", { name: "Inspector" })).toContainText("home.trips");
    expect(csp).toEqual([]);
  });

  test("the routes later views fill exist, and Close Project goes back", async ({ page }) => {
    await page.goto("./");
    await page.getByRole("button", { name: "Open Example Project" }).click();
    await expect(page.getByRole("link", { name: /0 errors/ })).toBeVisible({ timeout: 30_000 });
    for (const [hash, heading] of [
      ["#/screens/trip.timeline", "Timeline"],
      ["#/flows", "Flows"],
      ["#/flows/add-activity/edit", "Add an activity"],
      ["#/flows/add-activity/walk", "Add an activity"],
      ["#/map", "App map"],
    ] as const) {
      await page.goto(`./${hash}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    }
    await page.getByRole("button", { name: /^travel-app/ }).click();
    await page.getByRole("menuitem", { name: "Close Project" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Starboard");
  });

  test("works by keyboard: Explore is reachable with Tab and opens with Enter", async ({ page, browserName }) => {
    // Safari's Tab skips buttons unless the user turns on "Press Tab to
    // highlight each item"; Option-Tab is its key for every control.
    const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
    await page.goto("./");
    const explore = page.getByRole("button", { name: "Open Example Project" });
    for (let i = 0; i < 10 && !(await explore.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press(tab);
    }
    await expect(explore).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#\/gallery$/);
  });
});

test("does not advertise New Project when browser folder creation is unavailable", async ({ page }) => {
  const csp = cspViolations(page);
  await page.addInitScript(() => { Reflect.deleteProperty(globalThis, "showDirectoryPicker"); });
  await page.goto("./");
  await expect(page.getByRole("button", { name: "New Project…", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Open Example Project", exact: true }).click();
  await expect(page).toHaveURL(/#\/gallery$/);
  await page.getByRole("button", { name: /^travel-app/ }).click();
  await expect(page.getByRole("menuitem", { name: "New Project…", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});
