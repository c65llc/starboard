// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The canvas: the screen's wireframe with an HTML hit layer over it. Clicking
// or arrowing to a region selects it by path, in step with the region tree
// and the inspector; Enter or a double-click edits its label in place.

import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { expectNoAxeViolations, hostFiles, openFiles, REGISTRY } from "./helpers.ts";
import { canvasProject, DUPLICATES, OVERFLOW, OVERFLOW_REGIONS } from "./fixtures/canvas.ts";

async function openScreen(page: Page, id: string): Promise<void> {
  await page.goto("./");
  await openFiles(page, canvasProject(), "canvas");
  await page.evaluate((s) => {
    location.hash = `#/screens/${s}`;
  }, id);
  await expect(page.getByRole("img", { name: new RegExp(`^Wireframe of ${id.replace(".", "\\.")} `) })).toBeVisible();
}

const canvas = (page: Page) => page.getByRole("listbox", { name: /^Regions of / });
const option = (page: Page, name: RegExp | string) => canvas(page).getByRole("option", { name });
const tree = (page: Page) => page.getByRole("tree", { name: /^Layout/ });
const row = (page: Page, name: string) => tree(page).getByRole("treeitem", { name: new RegExp(`^${name} `) });
const selectedRows = (page: Page): Locator => tree(page).locator('[aria-selected="true"]');

test("clicking a region selects its row in the tree and fills the inspector; the tree selects on the canvas", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  await expect(canvas(page)).toHaveAccessibleName("Regions of Timeline on phone");
  await option(page, /^add-activity /).click();
  await expect(option(page, /^add-activity /)).toHaveAttribute("aria-selected", "true");
  await expect(row(page, "add-activity")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("form", { name: "Region · add-activity" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Selected add-activity" })).toBeVisible();

  // The reverse: the tree's row selects its option.
  const other = tree(page).getByRole("treeitem").first();
  await other.click();
  await expect(canvas(page).locator('[aria-selected="true"]')).toHaveCount(1);
  await expect(option(page, /^add-activity /)).toHaveAttribute("aria-selected", "false");

  // A click on the empty area clears the selection.
  await canvas(page).click({ position: { x: 1, y: 1 }, force: true });
  await expect(canvas(page).locator('[aria-selected="true"]')).toHaveCount(0);
  await expect(selectedRows(page)).toHaveCount(0);
});

test("the wireframe is not drawn again when the selection changes", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  const img = page.getByRole("img", { name: /^Wireframe of trip\.timeline/ });
  const src = await img.getAttribute("src");
  await img.evaluate((el) => el.setAttribute("data-same", "yes"));
  await option(page, /^add-activity /).click();
  await expect(option(page, /^add-activity /)).toHaveAttribute("aria-selected", "true");
  await expect(img).toHaveAttribute("data-same", "yes");
  expect(await img.getAttribute("src")).toBe(src);
  expect(decodeURIComponent(src ?? "")).not.toContain('class="highlight"');
});

test("duplicate names: the second region alone is selected, by its path", async ({ page }) => {
  await openScreen(page, DUPLICATES);
  const same = option(page, /^same /);
  await expect(same).toHaveCount(2);
  await same.nth(1).click();
  await expect(same.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(same.nth(0)).toHaveAttribute("aria-selected", "false");
  await expect(selectedRows(page)).toHaveCount(1);
  await expect(selectedRows(page)).toHaveAttribute("data-path", "layout[1]");
});

test("keyboard: Tab in, Down selects, Enter edits the label, Mod+Z restores it", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  await expect(option(page, /^app-bar /)).toBeVisible();
  const options = canvas(page).getByRole("option");
  await expect(canvas(page).locator('[tabindex="0"]')).toHaveCount(1);
  await option(page, /^app-bar /).focus();
  await page.keyboard.press("ArrowDown");
  await expect(options.nth(1)).toBeFocused();
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  const path = await options.nth(1).getAttribute("data-path");
  await expect(selectedRows(page)).toHaveAttribute("data-path", path ?? "");

  await page.keyboard.press("End");
  await expect(options.last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(options.first()).toBeFocused();

  await option(page, /^add-activity /).focus();
  await page.keyboard.press("Enter");
  const input = page.getByRole("textbox", { name: "Label of add-activity" });
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("Add activity");
  await expect(page.getByRole("status").filter({ hasText: "Editing the label of add-activity" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Plan a stop");
  await page.keyboard.press("Enter");
  await expect(input).toHaveCount(0);
  await expect(option(page, /^add-activity /)).toBeFocused();
  await expect(page.getByRole("form", { name: "Region · add-activity" }).getByLabel("Label", { exact: true })).toHaveValue("Plan a stop");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("label: Plan a stop");

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toContain("Plan a stop");
  await expect(page.getByRole("form", { name: "Region · add-activity" }).getByLabel("Label", { exact: true })).toHaveValue("Add activity");
});

test("label editing: Escape cancels, an unchanged label is no edit, double-click opens it", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  const before = (await hostFiles(page))[REGISTRY];
  await option(page, /^add-activity /).dblclick();
  const input = page.getByRole("textbox", { name: "Label of add-activity" });
  await expect(input).toBeFocused();
  await page.keyboard.type(" extra");
  await page.keyboard.press("Escape");
  await expect(input).toHaveCount(0);
  await expect(option(page, /^add-activity /)).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(input).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(input).toHaveCount(0);
  await expect(option(page, /^add-activity /)).toBeFocused();
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

test("Escape clears the selection", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  await option(page, /^add-activity /).click();
  await page.keyboard.press("Escape");
  await expect(canvas(page).locator('[aria-selected="true"]')).toHaveCount(0);
  await expect(selectedRows(page)).toHaveCount(0);
});

test("clipped: a region the layout clips away has no option, and nothing is logged", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await openScreen(page, OVERFLOW);
  await expect(tree(page).getByRole("treeitem")).toHaveCount(OVERFLOW_REGIONS);
  const shown = await canvas(page).getByRole("option").count();
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(OVERFLOW_REGIONS);
  await expect(option(page, new RegExp(`^row-${OVERFLOW_REGIONS} `))).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const scheme of ["light", "dark"] as const) {
  test(`axe finds nothing on the canvas in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await openScreen(page, "trip.timeline");
    await expectNoAxeViolations(page);
    await option(page, /^add-activity /).click();
    await expectNoAxeViolations(page);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Label of add-activity" })).toBeFocused();
    await expectNoAxeViolations(page);
  });
}
