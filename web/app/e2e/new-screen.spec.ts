// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A fresh project with an empty registry is not a dead end: New screen…,
// in the screen picker and the project menu, opens a dialog whose ID is checked against core's form, and adding the
// screen saves screens.yaml and opens the new screen.

import { expect, test } from "./test.ts";
import { cspViolations, expectNoAxeViolations, expectScreenListed, hostFiles, openFiles, openFilesGallery, openScreenPicker, REGISTRY, screenPicker } from "./helpers.ts";

const empty = {
  "starboard.yaml": "version: 1\nplatforms:\n  ios:\n    formFactors: [phone]\nareas: [home, account]\n",
  [REGISTRY]: "screens: {}\n",
};

test("New screen retains picker focus during pointer press and also opens by keyboard", async ({ page, browserName }) => {
  await page.goto("./");
  await openFiles(page, empty, "fresh");
  await openScreenPicker(page);
  const field = page.getByRole("combobox", { name: "Go to screen" });
  const action = page.getByRole("button", { name: "New screen…" });
  await action.hover();
  await page.mouse.down();
  await expect(field).toBeFocused();
  await page.mouse.up();
  const dialog = page.getByRole("dialog", { name: "New screen" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Title")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(screenPicker(page)).toBeFocused();

  await openScreenPicker(page);
  // Safari uses Option-Tab to include every control in keyboard traversal.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(action).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Title")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(screenPicker(page)).toBeFocused();
});

test("an empty registry offers New screen… in the screen picker, and the dialog adds one", async ({ page }) => {
  const csp = cspViolations(page);
  await page.goto("./");
  await openFiles(page, empty, "fresh");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Screens");
  await expect(page.getByRole("main")).toContainText("No screens yet: add one with New screen… in the screen picker or the project menu.");

  const open = screenPicker(page);
  await openScreenPicker(page);
  await page.getByRole("button", { name: "New screen…" }).click();
  const dialog = page.getByRole("dialog", { name: "New screen" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Title")).toBeFocused();
  await expectNoAxeViolations(page);

  // Escape closes it and gives focus back.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();

  await page.keyboard.press("ControlOrMeta+p");
  await page.getByRole("button", { name: "New screen…" }).click();
  await dialog.getByLabel("ID").fill("start");
  await dialog.getByLabel("Title").fill("Start");
  await dialog.getByRole("button", { name: "Add screen" }).click();
  await expect(dialog.getByRole("alert")).toContainText("start is not a screen ID. Use lower-case words");
  await expect(dialog).toBeVisible();

  await dialog.getByLabel("ID").fill("home.start");
  await expect(dialog.getByRole("combobox", { name: "Area" })).toHaveValue("home");
  await dialog.getByRole("combobox", { name: "Presentation" }).selectOption("root");
  await dialog.getByRole("button", { name: "Add screen" }).click();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#\/screens\/home\.start$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Start");
  await expect(screenPicker(page)).toContainText("home.start");
  await expectScreenListed(page, "home.start");
  const yaml = (await hostFiles(page))[REGISTRY] ?? "";
  expect(yaml).toMatch(/home\.start:\n\s+title: Start\n\s+area: home\n\s+presentation: root\n\s+status: proposed/);
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("New Screen… in the project menu opens the dialog from any view, over the screen editor", async ({ page }) => {
  await page.goto("./");
  await openFilesGallery(page, { ...empty, [REGISTRY]: "screens:\n  home.start:\n    title: Start\n    area: home\n    presentation: root\n" }, "fresh");
  await page.getByRole("button", { name: /^fresh/ }).click();
  await page.getByRole("menuitem", { name: "New Screen…" }).click();
  await expect(page).toHaveURL(/#\/screens$/);
  const dialog = page.getByRole("dialog", { name: "New screen" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Title")).toBeFocused();
  await dialog.getByLabel("ID").fill("account.profile");
  await dialog.getByLabel("Title").fill("Profile");
  await dialog.getByRole("button", { name: "Add screen" }).click();
  await expect(page).toHaveURL(/#\/screens\/account\.profile$/);
  await expect(screenPicker(page)).toContainText("account.profile");
});
