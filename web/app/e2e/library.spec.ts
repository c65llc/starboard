// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen editor's sidebar is a library of what can go on a screen
// (@ruling:chrome-library): a search field (Mod+F), then Widgets (those
// linked to the design system's tokens apart, marked Airframe) and Regions
// grouped by kind. An item is dragged onto the canvas, to a place among the
// regions the drop indicator shows, or added with Enter where "+ Region"
// adds one. Screens are switched from the screen picker (Mod+P).

import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { expectNoAxeViolations, hostFiles, openFiles, pickScreen, REGISTRY } from "./helpers.ts";
import { EMPTY, GRID, MOVES } from "./fixtures/canvas.ts";
import { widgetsProject } from "./fixtures/widgets.ts";

async function openScreen(page: Page, id: string): Promise<void> {
  await page.goto("./");
  await openFiles(page, widgetsProject(), "widgets");
  await page.evaluate((s) => {
    location.hash = `#/screens/${s}`;
  }, id);
  await expect(page.getByRole("img", { name: new RegExp(`^Wireframe of ${id.replace(".", "\\.")} `) })).toBeVisible();
}

const library = (page: Page) => page.getByRole("tree", { name: "Library" });
const item = (page: Page, name: string | RegExp) => library(page).getByRole("treeitem", { name, exact: typeof name === "string" });
const heading = (page: Page, name: string) => library(page).getByRole("treeitem", { name: new RegExp(`^${name} \\d+$`) });
const search = (page: Page) => page.getByRole("searchbox", { name: "Search library" });
const canvas = (page: Page) => page.getByRole("listbox", { name: /^Regions of / });
const option = (page: Page, name: RegExp) => canvas(page).getByRole("option", { name });
const status = (page: Page) => page.locator(".canvas > [role=status]");
const layoutRow = (page: Page, name: string) => page.getByRole("tree", { name: /^Layout/ }).getByRole("treeitem", { name: new RegExp(`^${name} `) });

async function centre(el: Locator): Promise<{ x: number; y: number }> {
  await el.scrollIntoViewIfNeeded();
  const b = await el.boundingBox();
  if (!b) throw new Error("no box");
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

test("the screen editor's sidebar is a searchable component library, and screens are switched from the picker", async ({ page }) => {
  await openScreen(page, MOVES);
  const sidebar = page.getByRole("complementary", { name: "Navigator" });
  await expect(sidebar.getByRole("tree", { name: "Library" })).toBeVisible();
  await expect(sidebar.getByRole("navigation", { name: "Screens" })).toHaveCount(0);
  // No palette strip above the canvas: its kinds are here.
  await expect(page.getByRole("toolbar", { name: "Add a region" })).toHaveCount(0);
  await expect(heading(page, "Widgets")).toHaveText(/Widgets\s*3/);
  await expect(heading(page, "Airframe")).toHaveText(/Airframe\s*1/);
  await expect(heading(page, "Project")).toHaveText(/Project\s*2/);
  await expect(heading(page, "Regions")).toHaveText(/Regions\s*33/);
  for (const group of ["Layout", "Navigation", "Content", "Controls"]) await expect(heading(page, group)).toBeVisible();
  // The linked widget carries the Airframe badge; one the contract declared, not linked yet, says so.
  await expect(item(page, "toolbar widget Airframe")).toContainText("3 regions");
  await expect(item(page, "price-card widget Not linked")).toHaveAccessibleDescription(/Price card · 4 regions/);
  await expect(item(page, "search-bar widget")).toBeVisible();
  await expect(sidebar).toContainText("The design system also declares tokens for chip, with no widget in screens.yaml to place.");
  // A widget shows core's own drawing of it (renderWidget), as an image; a region kind a glyph of its regions.
  await expect(item(page, "toolbar widget Airframe").locator("img.library__thumb")).toHaveAttribute("src", /^data:image\/svg\+xml,/);
  await expect(item(page, "toolbar widget Airframe").locator("svg.glyph")).toHaveCount(0);
  await expect(item(page, "text").locator("svg.glyph rect")).not.toHaveCount(0);
  await expectNoAxeViolations(page);

  // A section closes and opens.
  await heading(page, "Regions").click();
  await expect(heading(page, "Regions")).toHaveAttribute("aria-expanded", "false");
  await expect(item(page, "text")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(item(page, "text")).toBeVisible();
  // Screens are switched from the picker in the subbar, which the library leaves in place.
  await pickScreen(page, EMPTY);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Empty");
  await expect(sidebar.getByRole("tree", { name: "Library" })).toBeVisible();
});

test("search filters by name, kind, description and source; Mod+F focuses it and Escape clears it", async ({ page }) => {
  await openScreen(page, MOVES);
  await option(page, /^intro /).click();
  await page.keyboard.press("ControlOrMeta+f");
  await expect(search(page)).toBeFocused();
  await page.keyboard.type("airframe");
  await expect(library(page).getByRole("treeitem", { name: /widget/ })).toHaveCount(1);
  await expect(item(page, "toolbar widget Airframe")).toBeVisible();
  await expect(heading(page, "Regions")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "1 item match" })).toBeAttached();

  await search(page).fill("button");
  await expect(item(page, "price-card widget Not linked")).toBeVisible();
  await expect(item(page, "action")).toBeVisible();
  await search(page).fill("built-in image");
  await expect(library(page).getByRole("treeitem", { name: /^(?!Regions|Content)/ })).toHaveText([/^media/]);
  await expectNoAxeViolations(page);

  await page.keyboard.press("Escape");
  await expect(search(page)).toHaveValue("");
  await expect(heading(page, "Widgets")).toBeVisible();
  await search(page).fill("nothing-matches-this");
  await expect(page.getByRole("complementary", { name: "Navigator" })).toContainText("Nothing in the library matches.");
});

test("keyboard: Enter on a widget adds an instance of it after the selection, announced; Mod+Z takes it back", async ({ page }) => {
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY] ?? "";
  await option(page, /^intro /).click();
  await page.keyboard.press("ControlOrMeta+f");
  await page.keyboard.type("price");
  await page.keyboard.press("ArrowDown");
  await expect(item(page, "price-card widget Not linked")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("Added price-card, an instance of price-card");
  await expect(layoutRow(page, "price-card")).toHaveAttribute("data-path", "layout[1]");
  await expect(layoutRow(page, "price-card")).toHaveAttribute("aria-selected", "true");
  await expect(item(page, "price-card widget Not linked")).toBeFocused();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("- {region: price-card, widget: price-card}");
  const after = (await hostFiles(page))[REGISTRY] ?? "";
  expect(after.indexOf("region: intro")).toBeLessThan(after.indexOf("region: price-card, widget"));
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before);
});

test("dragging a region kind from the library into an empty section puts it there, with the drop indicator", async ({ page }) => {
  await openScreen(page, EMPTY);
  const hollow = await centre(option(page, /^hollow /));
  const from = await centre(item(page, "banner"));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(hollow.x, hollow.y, { steps: 12 });
  await expect(page.locator(".canvas__drop")).toHaveAttribute("data-into", "layout[1]");
  await expect(page.locator(".canvas__drop")).not.toHaveClass(/canvas__drop--pending/);
  await expect(page.locator(".library__ghost")).toHaveText("banner");
  await expect(status(page)).toHaveText("Adding banner");
  await page.mouse.up();
  await expect(status(page)).toHaveText("Added banner");
  await expect(page.locator(".library__ghost")).toHaveCount(0);
  await expect(layoutRow(page, "banner")).toHaveAttribute("data-path", "layout[1].children[0]");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toMatch(/region: hollow\n\s+kind: section\n\s+children:\n\s+- \{region: banner, kind: banner\}/);
});

test("dragging a region kind from the library onto a grid drops it at the cell pointed at, row and column", async ({ page }) => {
  await openScreen(page, GRID);
  // cells is three columns: A B C, then D E. The start of the second row,
  // before D, is a cell of its own, apart from the end of the first, after C.
  const d = await option(page, /^cell-d /).boundingBox();
  if (!d) throw new Error("no box");
  const from = await centre(item(page, "banner"));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(d.x + 4, d.y + d.height / 2, { steps: 12 });
  const drop = page.locator(".canvas__drop");
  await expect(drop).toHaveAttribute("data-into", "layout[0]");
  await expect(drop).toHaveAttribute("data-index", "3");
  await expect(drop).toHaveClass(/canvas__drop--v/);
  await expect(drop).not.toHaveClass(/canvas__drop--pending/);
  await page.mouse.up();
  await expect(status(page)).toHaveText("Added banner");
  await expect(layoutRow(page, "banner")).toHaveAttribute("data-path", "layout[0].children[3]");
  await expect
    .poll(async () => (await hostFiles(page))[REGISTRY])
    .toMatch(/region: cells\n\s+kind: grid\n\s+columns: 3\n\s+children:\n(\s+- \{region: cell-[abc], [^\n]+\n){3}\s+- \{region: banner, kind: banner\}\n\s+- \{region: cell-d, /);

  // And past the last cell, at the end of the second row: index 5.
  const e = await option(page, /^cell-e /).boundingBox();
  if (!e) throw new Error("no box");
  const from2 = await centre(item(page, "divider"));
  await page.mouse.move(from2.x, from2.y);
  await page.mouse.down();
  await page.mouse.move(e.x + e.width - 2, e.y + e.height / 2, { steps: 12 });
  await expect(drop).toHaveAttribute("data-into", "layout[0]");
  await expect(drop).toHaveAttribute("data-index", "6");
  await page.mouse.up();
  await expect(status(page)).toHaveText("Added divider");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toMatch(/- \{region: cell-e, [^\n]+\n\s+- \{region: divider, kind: divider\}/);
});

test("dragging a widget from the library onto the canvas adds an instance where it is dropped", async ({ page }) => {
  await openScreen(page, EMPTY);
  const before = (await hostFiles(page))[REGISTRY] ?? "";
  const hollow = await centre(option(page, /^hollow /));
  const from = await centre(item(page, "toolbar widget Airframe"));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(hollow.x, hollow.y, { steps: 12 });
  await expect(page.locator(".canvas__drop")).toHaveAttribute("data-into", "layout[1]");
  await expect(status(page)).toHaveText("Adding toolbar");
  await expectNoAxeViolations(page);
  await page.mouse.up();
  await expect(status(page)).toHaveText("Added toolbar, an instance of toolbar");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toMatch(/region: hollow\n\s+kind: section\n\s+children:\n\s+- \{region: toolbar, widget: toolbar\}/);
  // The instance draws its widget's regions.
  await expect(option(page, /^toolbar\/title /)).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before);
});

test("on the Source tab the library offers nothing to add, and says how to", async ({ page }) => {
  await openScreen(page, MOVES);
  await page.getByRole("tab", { name: "Source" }).click();
  await expect(item(page, "text")).toHaveAttribute("aria-disabled", "true");
  await item(page, "text").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Can't add text: show a layout tab" })).toBeAttached();
});

test("links a selected widget to declared tokens and supports undo and redo", async ({ page }) => {
  const files = widgetsProject();
  // The shared canvas fixture intentionally contains duplicate names and an undeclared demo area.
  files["starboard.yaml"] = (files["starboard.yaml"] ?? "").replace("areas: [", "areas: [demo, ");
  files[REGISTRY] = (files[REGISTRY] ?? "").replace("{region: same, kind: text, label: Second}", "{region: second, kind: text, label: Second}");
  files[REGISTRY] = (files[REGISTRY] ?? "").replace("      - region: card\n        kind: section\n", "      - region: card\n        kind: section\n        style: {surface: surface}\n");
  await page.goto("./");
  await openFiles(page, files, "token linking");
  await page.evaluate(id => { location.hash = `#/screens/${id}`; }, MOVES);
  const sidebar = page.getByRole("region", {name: "Library", exact: true});
  await item(page, /toolbar/).click();
  await expect(sidebar.getByRole("button", {name: "Link to Tokens", exact: true})).toHaveCount(0);
  await item(page, /search-bar/).click();
  await expect(sidebar.getByRole("button", {name: "Link to Tokens", exact: true})).toHaveCount(0);
  await item(page, /price-card/).click();
  const link = sidebar.getByRole("button", {name: "Link to Tokens", exact: true});
  await expect(link).toBeVisible();
  await link.focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("tokens: price-card");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("surface: price-card-card-surface");
  await expect(link).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(files[REGISTRY]);
  await expect(link).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("tokens: price-card");
  await expect(link).toHaveCount(0);
  await expectNoAxeViolations(page);
});

test("reports the original token-link refusal without changing the source", async ({ page }) => {
  const original = widgetsProject();
  await page.goto("./");
  await openFiles(page, original, "invalid source");
  await page.evaluate(id => {location.hash = `#/screens/${id}`;}, MOVES);
  await item(page, /price-card/).click();
  await page.getByRole("button", {name: "Link to Tokens", exact: true}).click();
  await expect(page.getByText("Not linked: linkWidget: the project has load errors; fix the errors lint reports, then retry", {exact: true})).toBeVisible();
  expect(await hostFiles(page)).toEqual(original);
  await expectNoAxeViolations(page);
});
