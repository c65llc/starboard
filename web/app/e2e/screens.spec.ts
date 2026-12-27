// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen editor, on the example project in a memory host: the list,
// the wireframe, the region tree by keyboard, the inspector's edits, the
// lint panel and Fix automatically, Override layout and the Source tab.

import type { Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { travelApp } from "./fixtures/travel-app.ts";
import { changedPaths, coreFormat, cspViolations, expectNoAxeViolations, hostFiles, openExample, openFiles, pickScreen, REGISTRY, screenPicker } from "./helpers.ts";

async function openTimeline(page: Page): Promise<void> {
  await openExample(page);
  await pickScreen(page, "trip.timeline");
  await expect(page).toHaveURL(/#\/screens\/trip\.timeline$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Timeline");
}

const tree = (page: Page) => page.getByRole("tree", { name: /^Layout/ });
const region = (page: Page, name: string) => tree(page).getByRole("treeitem", { name: new RegExp(`^${name} `) });
const saveStatus = (page: Page) => page.getByRole("status").filter({ hasText: /Saved|[Nn]ot saved|kept/ });

async function treeOrder(page: Page): Promise<string[]> {
  const names = await tree(page).getByRole("treeitem").allTextContents();
  return names.map((n) => n.trim().split(/\s+/)[0] ?? "");
}

test("shows a screen: header, form factors, wireframe as an image, references; axe finds nothing", async ({ page }) => {
  const csp = cspViolations(page);
  await openTimeline(page);
  const main = page.getByRole("main");
  await expect(main.getByText("trip.timeline", { exact: true }).first()).toBeVisible();
  const tabs = page.getByRole("tablist", { name: "View" });
  await expect(tabs.getByRole("tab")).toHaveText(["phone", "web-narrow", "web-wide · override", "Source"]);
  await expect(tabs.getByRole("tab", { name: "phone" })).toHaveAttribute("aria-selected", "true");

  const wireframe = page.getByRole("img", { name: /Wireframe of trip\.timeline on phone/ });
  await expect(wireframe).toBeVisible();
  const src = await wireframe.getAttribute("src");
  expect(src?.startsWith("data:image/svg+xml,")).toBe(true);
  expect(await page.locator("main svg:not(.icon)").count()).toBe(0); // never inlined (the glyphs are the chrome's icons)

  const refs = page.getByRole("region", { name: "References" });
  await expect(refs).toContainText("Used in flows");
  await expect(refs.getByRole("link", { name: /Add an activity/i })).toHaveAttribute("href", /#\/flows\/add-activity/);
  await expect(refs).toContainText("Navigates to");
  await expect(refs.getByRole("link", { name: "activity.add" })).toBeVisible();

  await page.getByRole("tab", { name: "web-wide · override" }).click();
  await expect(page.getByRole("img", { name: /on web-wide/ })).toBeVisible();
  await expect(tree(page)).toHaveAccessibleName("Layout · web-wide");
  await expect(region(page, "shell")).toBeVisible();

  await expectNoAxeViolations(page);
  // Reduced motion: no colour transition is caught half way.
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("the screen picker (Mod+P) filters by text and by status:proposed, groups by area, and Enter opens the screen", async ({ page }) => {
  await openExample(page);
  await page.keyboard.press("ControlOrMeta+p");
  const filter = page.getByRole("combobox", { name: "Go to screen" });
  await expect(filter).toBeFocused();
  const list = page.getByRole("listbox", { name: "Screens" });
  await expect(list.getByRole("group").first()).toBeVisible();
  await filter.fill("activity.");
  await expect(list.getByRole("option")).toHaveText([/^activity\.add/, /^activity\.detail/, /^activity\.invite/, /^activity\.place-search/]);
  await expect(list.getByRole("group")).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  await expect(filter).toHaveAttribute("aria-activedescendant", "screen-pick-activity_detail");
  await expectNoAxeViolations(page);
  await filter.fill("status:proposed");
  await expect(list.getByRole("option")).toHaveText([/^trip\.packing.*proposed/, /^sharing\.invite.*proposed/]);
  await filter.fill("nothing-matches-this");
  await expect(page.getByRole("dialog", { name: "Go to screen" })).toContainText("No screens match");
  await filter.fill("activity.detail");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/screens\/activity\.detail$/);
  await expect(filter).toBeHidden();
  await expect(screenPicker(page)).toBeFocused();
  await expect(screenPicker(page)).toContainText("activity.detail");

  // Escape closes it and gives focus back; a deep link still opens its screen.
  await page.keyboard.press("ControlOrMeta+p");
  await page.keyboard.press("Escape");
  await expect(filter).toBeHidden();
  await expect(screenPicker(page)).toBeFocused();
  await page.evaluate(() => {
    location.hash = "#/screens/trip.timeline";
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Timeline");
  await expect(screenPicker(page)).toContainText("trip.timeline");
});

test("edit label: changes the memory host's screens.yaml and the pages generated from it, formatted as core.format would", async ({ page }) => {
  await openTimeline(page);
  const before = await hostFiles(page);
  await region(page, "add-activity").click();
  const inspector = page.getByRole("form", { name: "Region · add-activity" });
  const label = inspector.getByLabel("Label", { exact: true });
  await expect(label).toHaveValue("Add activity");
  await label.fill("Add a plan");
  await label.press("Enter");
  await expect(saveStatus(page)).toHaveText(/Saved/);

  const after = await hostFiles(page);
  expect(changedPaths(before, after).filter((path) => !path.startsWith("docs/flows/generated/"))).toEqual([REGISTRY]);
  expect(changedPaths(before, after)).toContain("docs/flows/generated/wireframes/trip.timeline.phone.svg");
  const count = (text: string | undefined, of: string) => (text ?? "").split(of).length - 1;
  expect(count(after[REGISTRY], "label: Add a plan")).toBe(1);
  expect(count(after[REGISTRY], "label: Add activity")).toBe(count(before[REGISTRY], "label: Add activity") - 1);
  expect(await coreFormat(page, after)).not.toHaveProperty(REGISTRY);
  await expect(page.getByRole("img", { name: /Wireframe of trip\.timeline/ })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("the inspector's kind and presentation are selects, and to is a combobox of screen IDs", async ({ page }) => {
  await openTimeline(page);
  await region(page, "add-activity").click();
  const inspector = page.getByRole("form", { name: "Region · add-activity" });
  const kind = inspector.getByRole("combobox", { name: "Kind" });
  await expect(kind).toHaveValue("primary-action");
  expect(await kind.locator("option").allTextContents()).toContain("card");
  const to = inspector.getByRole("combobox", { name: "Navigates to" });
  await expect(to).toHaveValue("activity.add");
  const options = await page.locator(`datalist#${await to.getAttribute("list")} option`).evaluateAll((os) =>
    os.map((o) => (o as HTMLOptionElement).value),
  );
  expect(options).toContain("sharing.roster");
  const presentation = page.getByRole("form", { name: "Screen" }).getByRole("combobox", { name: "Presentation" });
  await expect(presentation).toHaveValue("tab");
  await presentation.selectOption("sheet");
  await expect(saveStatus(page)).toHaveText(/Saved/);
  expect((await hostFiles(page))[REGISTRY]).toMatch(/trip\.timeline:\n(?:.*\n)*?\s+presentation: sheet/);
});

test("a link to a screen that does not exist says so, offers the close one, and can create it in one change", async ({ page }) => {
  await openTimeline(page);
  await region(page, "add-activity").click();
  const inspector = page.getByRole("form", { name: "Region · add-activity" });
  const to = inspector.getByRole("combobox", { name: "Navigates to" });
  const before = await hostFiles(page);
  await to.fill("activity.ad");
  await to.press("Enter");
  await expect(inspector.getByRole("alert")).toHaveText("Destination not saved. No screen is called activity.ad.");
  await expect(saveStatus(page)).toContainText("Destination not saved");
  await expect(to).toHaveAttribute("aria-invalid", "true");
  await expectNoAxeViolations(page);
  expect(await hostFiles(page)).toEqual(before);
  await inspector.getByRole("button", { name: "Restore activity.add", exact: true }).click();
  await expect(to).toHaveValue("activity.add");
  await expect(page.getByRole("status").filter({ hasText: "Destination not saved" })).toHaveCount(0);
  await expect(inspector.getByRole("alert")).toHaveCount(0);
  expect(await hostFiles(page)).toEqual(before);

  await to.fill("trip.new-stop");
  await to.press("Enter");
  await inspector.getByRole("button", { name: "Create trip.new-stop", exact: true }).click();
  await expect(saveStatus(page)).toHaveText(/Saved/);
  await expect(to).toHaveValue("trip.new-stop");
  await expect(inspector.getByRole("alert")).toHaveCount(0);
  expect((await hostFiles(page))[REGISTRY]).toMatch(/ {2}trip\.new-stop:\n {4}title: New stop\n {4}area: trip\n/);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => hostFiles(page)).toEqual(before);
});

test("a selected region's fields are in view under the outline, however long that is", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("./");
  const files = travelApp();
  const rows = Array.from({ length: 60 }, (_, i) => `      - {region: row-${i}, kind: text, label: Row ${i}}`).join("\n");
  files[REGISTRY] = (files[REGISTRY] ?? "").replace(/( {2}trip\.timeline:\n(?:.*\n)*? {4}layout:\n)/, `$1${rows}\n`);
  await openFiles(page, files, "long outline");
  await page.goto("./#/screens/trip.timeline");
  const row = region(page, "row-50");
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(page.getByRole("form", { name: "Region · row-50" }).getByRole("textbox", { name: "Label" })).toBeInViewport();
  await expect(row).toBeInViewport();
});

test("move region by keyboard: arrows move focus, Enter selects, Alt+Up moves the region", async ({ page }) => {
  await openTimeline(page);
  expect(await treeOrder(page)).toEqual(["app-bar", "title", "info", "day-heading", "days", "item", "add-activity", "tabs"]);
  await region(page, "app-bar").focus();
  await page.keyboard.press("ArrowDown");
  await expect(region(page, "title")).toBeFocused();
  await page.keyboard.press("End");
  await expect(region(page, "tabs")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(region(page, "add-activity")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(region(page, "add-activity")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("form", { name: "Region · add-activity" })).toBeVisible();

  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => treeOrder(page)).toEqual(["app-bar", "title", "info", "day-heading", "add-activity", "days", "item", "tabs"]);
  await expect(region(page, "add-activity")).toBeFocused();
  await expect(region(page, "add-activity")).toHaveAttribute("aria-selected", "true");
  const yaml = (await hostFiles(page))[REGISTRY] ?? "";
  const timeline = yaml.slice(yaml.indexOf("  trip.timeline:"));
  expect(timeline.indexOf("region: add-activity")).toBeLessThan(timeline.indexOf("region: days"));

  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => treeOrder(page)).toEqual(["app-bar", "title", "info", "day-heading", "days", "item", "add-activity", "tabs"]);
  await expect(region(page, "add-activity")).toBeFocused();
});

const undone = (page: Page, what: "Undone" | "Redone") => page.getByRole("status").filter({ hasText: what });

test("undo and redo: Mod+Z and Mod+Shift+Z, and the buttons, undo a label rename", async ({ page }) => {
  await openTimeline(page);
  await region(page, "add-activity").click();
  const label = page.getByRole("form", { name: "Region · add-activity" }).getByLabel("Label", { exact: true });
  await label.fill("Add a plan");
  await label.press("Enter");
  await expect(saveStatus(page)).toHaveText(/Saved/);
  await expect(label).toHaveValue("Add a plan");

  // The tree shows names, not labels, so the inspector's Label field is where the text shows.
  // The text field keeps its own undo; leaving it hands the keys to the view.
  await region(page, "add-activity").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(undone(page, "Undone")).toBeVisible();
  await expect(label).toHaveValue("Add activity");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(undone(page, "Redone")).toBeVisible();
  await expect(label).toHaveValue("Add a plan");

  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  await expect(redo).toBeDisabled();
  await undo.click();
  await expect(label).toHaveValue("Add activity");
  await expect(undo).toBeDisabled();
  await redo.click();
  await expect(label).toHaveValue("Add a plan");
  await expect(redo).toBeDisabled();
  await expectNoAxeViolations(page);
});

test("the Label field keeps its own undo: Mod+Z in it undoes its typing, not the history", async ({ page }) => {
  await openTimeline(page);
  await region(page, "add-activity").click();
  const label = page.getByRole("form", { name: "Region · add-activity" }).getByLabel("Label", { exact: true });
  await label.fill("Add a plan");
  await label.press("Enter");
  await expect(saveStatus(page)).toHaveText(/Saved/);
  const saved = (await hostFiles(page))[REGISTRY];
  expect(saved).toContain("label: Add a plan");
  const undoButton = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undoButton).toBeEnabled();

  // Typed into the field, then Mod+Z there: the field takes back what was typed, and the
  // history's step (the rename saved above) stays where it was.
  await label.press("End");
  await label.pressSequentially(" now");
  await expect(label).toHaveValue("Add a plan now");
  await label.press("ControlOrMeta+z");
  await expect(label).not.toHaveValue("Add a plan now");
  await expect(undone(page, "Undone")).toHaveCount(0);
  expect((await hostFiles(page))[REGISTRY]).toBe(saved);
  await expect(undoButton).toBeEnabled();
  await expect(label).toBeFocused();
});

test("undo puts back a region moved by Alt+Down, with the moved region selected", async ({ page }) => {
  await openTimeline(page);
  const start = await treeOrder(page);
  await region(page, "title").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => treeOrder(page)).not.toEqual(start);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => treeOrder(page)).toEqual(start);
  await expect(region(page, "title")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("form", { name: "Region · title" })).toBeVisible();
});

test("undo restores a removed region and selects it again", async ({ page }) => {
  await openTimeline(page);
  const start = await treeOrder(page);
  await region(page, "add-activity").click();
  await page.getByRole("button", { name: "Remove add-activity" }).click();
  await expect.poll(() => treeOrder(page)).not.toContain("add-activity");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => treeOrder(page)).toEqual(start);
  await expect(region(page, "add-activity")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("form", { name: "Region · add-activity" })).toBeVisible();
});

test("lint click selects the region a finding is about, and an edit leaves nothing generated stale", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await openTimeline(page);
  const before = await hostFiles(page);
  await region(page, "add-activity").click();
  const label = page.getByRole("form", { name: "Region · add-activity" }).getByLabel("Label", { exact: true });
  await label.fill("Add an activity to any day of this trip, right now");
  await label.press("Enter");
  await expect(saveStatus(page)).toHaveText(/Saved/);

  const lint = page.getByRole("region", { name: "Problems" });
  const finding = lint.getByRole("button", { name: /label-too-long/ });
  await expect(finding).toBeVisible();
  await expect(lint.getByRole("listitem").filter({ hasText: "generated-stale" })).toHaveCount(0);
  await expect(lint.getByRole("button", { name: /automatically$/ })).toHaveCount(0);
  const message = finding.locator(".finding__message");
  await expect.poll(() => message.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

  // Each finding links its rule's page, beside the button, opening a new tab.
  const docs = lint.getByRole("link", { name: "Docs for label-too-long" }).first();
  await expect(docs).toHaveAttribute("href", "https://starboard.uijig.com/rules/label-too-long/");
  await expect(docs).toHaveAttribute("target", "_blank");
  await expect(docs).toHaveAttribute("rel", "noopener noreferrer");
  await expect(lint.getByRole("listitem").getByRole("link")).toHaveCount(await lint.getByRole("listitem").count());

  // Go elsewhere, then let the finding bring the editor back.
  await pickScreen(page, "home.trips");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your trips");
  await finding.click();
  await expect(page).toHaveURL(/#\/screens\/trip\.timeline$/);
  await expect(region(page, "add-activity")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("form", { name: "Region · add-activity" })).toBeVisible();
  await expectNoAxeViolations(page);

  await expect(page.getByRole("link", { name: /0 errors, 1 warning/ })).toBeVisible();
  const changed = changedPaths(before, await hostFiles(page));
  expect(changed).toContain(REGISTRY);
  expect(changed).toContain("docs/flows/generated/wireframes/trip.timeline.phone.svg");
});

test("Override layout copies the default layout into layouts.<form factor>", async ({ page }) => {
  await openTimeline(page);
  await page.getByRole("tab", { name: "web-narrow" }).click();
  await expect(tree(page)).toHaveAccessibleName("Layout · web-narrow (default layout)");
  await page.getByRole("button", { name: "Override layout for web-narrow" }).click();
  await expect(saveStatus(page)).toHaveText(/Saved/);
  await expect(page.getByRole("tab", { name: "web-narrow · override" })).toHaveAttribute("aria-selected", "true");
  await expect(tree(page)).toHaveAccessibleName("Layout · web-narrow");
  expect(await treeOrder(page)).toEqual(["app-bar", "title", "info", "day-heading", "days", "item", "add-activity", "tabs"]);
  const yaml = (await hostFiles(page))[REGISTRY] ?? "";
  expect(yaml).toMatch(/layouts:\n(?:.*\n)*?\s+web-narrow:\n\s+- region: app-bar/);
});

test("the Source tab shows screens.yaml, read-only while it parses", async ({ page }) => {
  const csp = cspViolations(page);
  await openTimeline(page);
  await page.getByRole("tab", { name: "Source" }).click();
  const editor = page.getByRole("textbox", { name: "screens.yaml source" });
  await expect(editor).toBeVisible();
  await expect(editor).toHaveAttribute("aria-readonly", "true");
  // It opens where the screen that was shown is written.
  await expect(editor).toContainText("trip.timeline:");
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("Add region inserts after the selected region, and Remove takes it out again", async ({ page }) => {
  await openTimeline(page);
  await region(page, "add-activity").click();
  await page.getByRole("button", { name: "Add region" }).click();
  await expect(saveStatus(page)).toHaveText(/Saved/);
  await expect.poll(() => treeOrder(page)).toEqual(["app-bar", "title", "info", "day-heading", "days", "item", "add-activity", "region", "tabs"]);
  await expect(region(page, "region")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("form", { name: "Region · region" })).toBeVisible();

  await page.getByRole("button", { name: "Remove region" }).click();
  await expect.poll(() => treeOrder(page)).toEqual(["app-bar", "title", "info", "day-heading", "days", "item", "add-activity", "tabs"]);
  expect((await hostFiles(page))[REGISTRY]).not.toContain("region: region");
});

test("Down through the library: each focused row, and its ring, sits clear of the scrolling pane's edges", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await openTimeline(page);
  const pane = page.locator(".library__tree");
  await page.getByRole("searchbox", { name: "Search library" }).focus();
  await page.keyboard.press("ArrowDown");
  // Far enough that the pane scrolls.
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press("ArrowDown");
    const gap = await page.evaluate(() => {
      const a = document.activeElement;
      const p = document.querySelector(".library__tree")?.getBoundingClientRect();
      if (!a?.matches(".library__row") || !p) return null;
      const b = a.getBoundingClientRect();
      return Math.min(b.top - p.top, p.bottom - b.bottom);
    });
    expect(gap, `row ${i} keeps keyboard focus`).not.toBeNull();
    expect(gap, `row ${i}`).toBeGreaterThanOrEqual(3);
  }
  expect(await pane.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});

test("draws a screen in the state chosen for it", async ({ page }) => {
  await openTimeline(page);
  const state = page.getByRole("combobox", { name: "State" });
  await expect(state.getByRole("option")).toHaveText(["empty (opens in)", "ended", "read-only"]);
  await expect(page.getByRole("img", { name: "Wireframe of trip.timeline on phone" })).toBeVisible();
  await state.selectOption("ended");
  await expect(page.getByRole("img", { name: "Wireframe of trip.timeline on phone in ended" })).toBeVisible();
  await expect(tree(page)).toBeVisible();
  await pickScreen(page, "activity.add");
  await expect(page.getByRole("combobox", { name: "State" })).toHaveCount(0);
});
