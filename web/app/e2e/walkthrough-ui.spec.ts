// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What the December 2026 walkthrough review asked of the UI, as a reader
// meets it: problems listed without leaving the view, wireframes that can be
// read, and a flow started from a list of steps.

import type { Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { travelApp } from "./fixtures/travel-app.ts";
import { cspViolations, expectNoAxeViolations, hostFiles, openExample, openFiles, REGISTRY } from "./helpers.ts";

const go = (page: Page, hash: string) => page.evaluate((to) => { location.hash = to; }, hash);

test("the problems indicator lists them over the view, that view's own first, and Escape goes back to it", async ({ page }) => {
  const csp = cspViolations(page);
  await page.goto("./");
  const files = travelApp();
  files[REGISTRY] = (files[REGISTRY] ?? "").replace("- region: add-activity\n        kind: primary-action\n        label: Add activity", "- region: add-activity\n        kind: primary-action\n        label: Add an activity to any day of this trip, right now");
  await openFiles(page, files, "travel-app");
  await go(page, "#/screens/home.trips");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your trips");
  const indicator = page.getByRole("link", { name: /^Lint:/ });
  await indicator.click();
  const panel = page.getByRole("dialog", { name: "All problems" });
  await expect(panel).toBeFocused();
  await expect(page).toHaveURL(/#\/screens\/home\.trips\?problems$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your trips");
  await expect(panel.getByRole("button", { name: /label-too-long/ })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(/#\/screens\/home\.trips$/);

  await go(page, "#/screens/trip.timeline?problems");
  await expect(panel.getByRole("heading", { level: 3 }).first()).toHaveText("On this screen");
  // A finding goes to what it is about, and the list closes.
  await panel.getByRole("button", { name: /label-too-long/ }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("option", { name: /^add-activity / })).toHaveAttribute("aria-selected", "true");
  expect(csp).toEqual([]);
});

test("a wide wireframe fits the window, and a zoom chosen in the editor holds in Play", async ({ page }) => {
  await openExample(page);
  await go(page, "#/screens/auth.sign-in");
  await page.getByRole("tab", { name: /^web-wide/ }).click();
  const image = page.getByRole("img", { name: /^Wireframe of auth\.sign-in/ });
  await expect(image).toBeVisible();
  const width = async () => (await image.boundingBox())?.width ?? 0;
  const fitted = await width();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.getByRole("combobox", { name: "Canvas zoom" }).selectOption("2");
  await expect.poll(width).toBeGreaterThan(fitted * 1.5);
  // The canvas scrolls, not the page.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.getByRole("link", { name: "Play", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Canvas zoom" })).toHaveValue("2");
  await page.getByRole("combobox", { name: "Canvas zoom" }).selectOption("fit");
  await expectNoAxeViolations(page);
});

test("a new flow's steps are chosen from its screens, and written with their diagram", async ({ page }) => {
  await openExample(page);
  await go(page, "#/flows");
  await page.getByRole("button", { name: "New flow" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New flow" });
  await dialog.getByLabel("Title").fill("Come back later");
  await dialog.getByRole("combobox", { name: "Entry screen" }).selectOption("auth.sign-in");
  await dialog.getByRole("button", { name: "Add flow" }).click();
  const steps = page.getByRole("region", { name: "Add the first steps" });
  await expect(steps).toBeVisible();
  await expectNoAxeViolations(page);
  const first = steps.getByRole("group", { name: "Step 1" });
  await expect(first.getByRole("combobox", { name: /^Screen/ })).toHaveValue("auth.sign-in");
  const region = first.getByRole("combobox", { name: /^Uses/ });
  await region.selectOption({ index: 1 });
  const used = await region.inputValue();
  await steps.getByRole("button", { name: "Add another step" }).click();
  await steps.getByRole("group", { name: "Step 2" }).getByRole("combobox", { name: /^Screen/ }).selectOption("home.trips");
  await steps.getByRole("button", { name: "Write these 2 steps" }).click();
  await expect(steps).toHaveCount(0);
  await expect.poll(async () => (await hostFiles(page))["docs/flows/flows/come-back-later.md"]).toContain(`1. Choose @auth.sign-in#${used}, which opens @home.trips.\n2. Look at @home.trips.`);
  await expect(page.getByRole("link", { name: /0 errors, 0 warnings/ })).toBeVisible();
  await expect(page.locator(".flow-preview svg").first()).toBeVisible();
});

test("a flow is deleted in the app, after its dialog says what git has of it, and Undo brings it back", async ({ page }) => {
  const FLOW = "docs/flows/flows/add-activity.md";
  const csp = cspViolations(page);
  await openExample(page);
  const text = (await hostFiles(page))[FLOW];
  expect(text).toBeTruthy();
  await go(page, "#/flows/add-activity/edit");
  await page.getByRole("button", { name: "Delete flow…" }).click();
  const dialog = page.getByRole("dialog", { name: /^Delete / });
  await expect(dialog.getByRole("status")).toContainText("can't tell from here whether git has");
  await expectNoAxeViolations(page);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Delete flow…" })).toBeFocused();

  await page.getByRole("button", { name: "Delete flow…" }).click();
  await dialog.getByRole("button", { name: "Delete flow", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => FLOW in (await hostFiles(page))).toBe(false);
  await expect(page).toHaveURL(/#\/flows$/);
  // Two screens only that flow used: warnings, not errors, and no stale page.
  await expect(page.getByRole("link", { name: /0 errors, 2 warnings/ })).toBeVisible();

  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await hostFiles(page))[FLOW]).toBe(text);
  await expect(page).toHaveURL(/#\/flows\/add-activity\/edit$/);
  await expect(page.locator(".toast")).toContainText("The flow add-activity is back.");
  await expect(page.getByRole("link", { name: /0 errors, 0 warnings/ })).toBeVisible();
  expect(csp).toEqual([]);
});
