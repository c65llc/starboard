// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The window's chrome (web/app/src/components/AppShell.tsx), as the
// docs/design rulings chrome-* rule it: neutral and native, no colour
// accent, no footer, the brand on the start screen alone, the version in
// About. Each test is a ruling's assertion (gantry lint checks the titles).

import type { Locator, Page } from "@playwright/test";

import { expectNoAxeViolations, hostFiles, openFilesGallery, openExample, openExampleGallery, REGISTRY } from "./helpers.ts";
import { expect, test } from "./test.ts";

/** isGrey says a colour ("r,g,b,a" from colourOf) has no hue: its channels differ by at most 2 (rounding). */
function isGrey(rgba: string): boolean {
  const [r = 0, g = 0, b = 0] = rgba.split(",").map(Number);
  return Math.max(r, g, b) - Math.min(r, g, b) <= 2;
}

const style = (el: Locator, prop: string) => el.evaluate((n, p) => getComputedStyle(n).getPropertyValue(p), prop);

/**
 * colourOf is el's computed colour property as sRGB "r,g,b,a": the browser
 * reports oklch() as written, so a canvas converts it.
 */
const colourOf = (el: Locator, prop: string) =>
  el.evaluate((n, p) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no 2d canvas");
    ctx.fillStyle = getComputedStyle(n).getPropertyValue(p);
    ctx.fillRect(0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data].join(",");
  }, prop);

/** openFolder is the start screen's primary button: Open Folder… where the browser edits in place, Open Folder (View Only)… elsewhere. */
const openFolder = (page: Page) => page.getByRole("button", { name: /^Open Folder/ });

/** projectMenu opens the toolbar's project menu, the open project's name. */
async function projectMenu(page: Page): Promise<Locator> {
  await page.getByRole("banner").getByRole("button", { name: /^travel-app/ }).click();
  return page.getByRole("menu", { name: "Project travel-app" });
}

test("the chrome has no colour accent: the primary button, the selection and the focus ring are grey, light and dark", async ({ page, browserName }) => {
  // Safari's Tab skips buttons unless the user turns on "Press Tab to
  // highlight each item"; Option-Tab is its key for every control.
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("./");
    const primary = openFolder(page);
    expect(isGrey(await colourOf(primary, "background-color"))).toBe(true);
    await primary.focus();
    await page.keyboard.press(`Shift+${tab}`);
    await page.keyboard.press(tab);
    expect(isGrey(await colourOf(primary, "outline-color"))).toBe(true);
    await page.getByRole("button", { name: "Open Example Project" }).click();
    await expect(page.getByRole("link", { name: /0 errors, 0 warnings/ })).toBeVisible({ timeout: 30_000 });
    await page.goto("./#/screens/trip.timeline");
    await page.getByRole("tree", { name: "Library" }).getByRole("treeitem", { name: "text", exact: true }).click();
    const selected = page.getByRole("tree", { name: "Library" }).locator('[aria-selected="true"]');
    await expect(selected).toBeVisible();
    expect(isGrey(await colourOf(selected, "background-color"))).toBe(true);
    const current = page.getByRole("navigation", { name: "Project" }).locator('[aria-current="page"]');
    expect(isGrey(await colourOf(current, "background-color"))).toBe(true);
    // Links are told by their underline, not a colour.
    const link = page.locator(".refs a").first();
    expect(await style(link, "text-decoration-line")).toBe("underline");
    expect(isGrey(await colourOf(link, "color"))).toBe(true);
  }
});

test("the chrome uses the system's fonts and ships none", async ({ page }) => {
  const fonts: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "font" || /\.woff2?$/.test(r.url())) fonts.push(r.url());
  });
  await openExampleGallery(page);
  const family = await style(page.locator("body"), "font-family");
  expect(family).toMatch(/system-ui/);
  expect(family).not.toMatch(/Inter/);
  expect(fonts).toEqual([]);
});

test("the start screen alone shows the app's icon, name and tagline", async ({ page }) => {
  await page.goto("./");
  const start = page.getByRole("main");
  await expect(start.getByRole("heading", { level: 1 })).toHaveText("Starboard");
  await expect(start.getByText("Screens and flows, as plain files.")).toBeVisible();
  await expect(start.locator("img.brand__icon")).toBeVisible();
  await page.getByRole("button", { name: "Open Example Project" }).click();
  await expect(page.getByRole("link", { name: /0 errors, 0 warnings/ })).toBeVisible({ timeout: 30_000 });
  // The project window: the toolbar leads with the project, never the app.
  const toolbar = page.getByRole("banner");
  await expect(toolbar).toContainText("travel-app");
  await expect(toolbar).not.toContainText("Starboard");
  await expect(page.locator("img.brand__icon")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Starboard home" })).toHaveCount(0);
});

test("there is no footer: no version, docs or offline line in the window", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
  await expect(page.locator("footer")).toHaveCount(0);
  await openExampleGallery(page);
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
  await expect(page.locator("footer")).toHaveCount(0);
  // About (closed) holds the version; nothing shown does.
  expect(await page.locator("body").innerText()).not.toMatch(/\bv\d+\.\d+\.\d+|Version|Works offline/);
});

test("About, from the project menu, shows the version, the license and the docs and source", async ({ page }) => {
  await openExampleGallery(page);
  const menu = await projectMenu(page);
  await menu.getByRole("menuitem", { name: "About Starboard" }).click();
  const about = page.getByRole("dialog", { name: "Starboard" });
  await expect(about).toBeVisible();
  await expect(about).toContainText(/Version \S+/);
  await expect(about).toContainText("AGPL-3.0-only");
  await expect(about.getByRole("link", { name: "Documentation" })).toBeVisible();
  await expect(about.getByRole("link", { name: "Source code" })).toBeVisible();
  await expectNoAxeViolations(page);
  await about.getByRole("button", { name: "OK" }).click();
  await expect(about).toBeHidden();
});

test("the project menu has the CLI's project commands: Fix Problems, Format Files and Generate Pages", async ({ page }) => {
  await openExampleGallery(page);
  const menu = await projectMenu(page);
  const items = await menu.getByRole("menuitem").allInnerTexts();
  const names = items.map((t) => t.replace(/\s+/g, " ").trim());
  const canCreate = await page.evaluate(() => "showDirectoryPicker" in globalThis);
  const fileCommands = canCreate ? ["New Project…", "New Screen…", "Open Folder…"] : ["New Screen…", "Open Folder…"];
  expect(names.slice(0, fileCommands.length)).toEqual(fileCommands);
  for (const name of ["Fix Problems", "Format Files", "Generate Pages"]) expect(names).toContain(name);
  expect(names.at(-1)).toMatch(/^Close Project/);
  await expectNoAxeViolations(page);
});

test("project commands undo and redo from Gallery, Flows and App map", async ({ page }) => {
  await page.goto("./");
  await openFilesGallery(page, {
    "starboard.yaml": "version: 1\nplatforms: {web: {formFactors: [phone]}}\nareas: [general]\n",
    [REGISTRY]: "screens: {home: {title: Home, area: general, presentation: root, status: proposed, purpose: Start, layout: [{region: heading, kind: text, label: Hello}]}}\n",
  }, "undo-project");
  const original = (await hostFiles(page))[REGISTRY];
  for (const view of ["gallery", "flows", "map"]) {
    await page.evaluate((name) => { location.hash = `#/${name}`; }, view);
    await page.getByRole("banner").getByRole("button", { name: /^undo-project/ }).click();
    await page.getByRole("menuitem", { name: "Format Files", exact: true }).click();
    await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toBe(original);
    const formatted = (await hostFiles(page))[REGISTRY];
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(original);
    await expect(page.getByText("Undone", { exact: true })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(formatted);
    await expect(page.getByText("Redone", { exact: true })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(original);
  }
  await expectNoAxeViolations(page);
});

test("Escape dismisses the open project menu while its trigger has focus", async ({ page }) => {
  await openExampleGallery(page);
  const trigger = page.getByRole("banner").getByRole("button", { name: /^travel-app/ });
  const menu = await projectMenu(page);
  await expect(menu).toBeVisible();
  await trigger.focus();
  await trigger.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  const reopened = await projectMenu(page);
  const item = reopened.getByRole("menuitem", { name: "Close Project" });
  await expect(item).toBeVisible();
  await item.focus();
  await page.keyboard.press("Escape");
  await expect(reopened).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("Close Project, in the project menu, goes back to the start screen", async ({ page }) => {
  await openExampleGallery(page);
  const menu = await projectMenu(page);
  await expect(menu.getByRole("menuitem", { name: /Close Project/ })).toBeVisible();
  await menu.getByRole("menuitem", { name: /Close Project/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Starboard");
  await expect(page.getByRole("button", { name: "Open Example Project" })).toBeVisible();
});

test("the toolbar holds the project menu, the view switcher, problems and the pane toggles", async ({ page }) => {
  await openExampleGallery(page);
  const toolbar = page.getByRole("banner");
  await expect(toolbar.getByRole("button", { name: /^travel-app/ })).toHaveAttribute("aria-haspopup", "menu");
  const views = toolbar.getByRole("navigation", { name: "Project" });
  await expect(views.getByRole("link")).toHaveText(["Gallery", "Screens", "Flows", "App map"]);
  await expect(toolbar.getByRole("link", { name: /^Lint: 0 errors, 0 warnings$/ })).toBeVisible();
  const inspector = toolbar.getByRole("button", { name: "Inspector" });
  await expect(inspector).toHaveAttribute("aria-pressed", /true|false/);
  await expectNoAxeViolations(page);
});

test("the sidebar is a source list: the view's navigator, its selected row grey, and it hides and shows", async ({ page }) => {
  await openExample(page);
  const sidebar = page.getByRole("complementary", { name: "Navigator" });
  const list = sidebar.getByRole("tree", { name: "Library" });
  await expect(list.getByRole("treeitem").first()).toBeVisible();
  await list.getByRole("treeitem", { name: "header", exact: true }).click();
  const row = list.locator('[aria-selected="true"]');
  expect(isGrey(await colourOf(row, "background-color"))).toBe(true);
  const sidebarBg = await style(sidebar, "background-color");
  const main = await style(page.locator(".window-main"), "background-color");
  expect(sidebarBg).not.toBe(main);
  await sidebar.getByRole("button", { name: "Hide sidebar" }).click();
  await expect(sidebar).toBeHidden();
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(sidebar).toBeVisible();
});

test("the inspector is a form of right-aligned labels in the right pane", async ({ page }) => {
  await openExample(page);
  await page.goto("./#/screens/trip.timeline");
  const pane = page.locator(".pane");
  await expect(pane).toBeVisible();
  const option = page.getByRole("option", { name: /^add-activity / });
  await option.click();
  const form = pane.getByRole("form", { name: /^Region · add-activity/ });
  await expect(form).toBeVisible();
  const label = form.locator(".field > span").first();
  expect(await style(label, "text-align")).toMatch(/right|end/);
});

test("controls are the system's: buttons, segmented controls, search fields and selects at the control heights", async ({ page }) => {
  await openExample(page);
  await page.goto("./#/screens/trip.timeline");
  const height = async (el: Locator) => Math.round((await el.boundingBox())?.height ?? 0);
  // The segmented view switcher, the library's search field and the inspector's selects share one height.
  const segmented = page.getByRole("navigation", { name: "Project" });
  expect(await height(segmented)).toBeGreaterThanOrEqual(22);
  expect(await height(segmented)).toBeLessThanOrEqual(30);
  const search = page.getByRole("searchbox", { name: "Search library" });
  expect(await height(search)).toBeGreaterThanOrEqual(22);
  expect(await height(search)).toBeLessThanOrEqual(30);
  await page.getByRole("option", { name: /^add-activity / }).click();
  const select = page.locator(".pane select").first();
  expect(await height(select)).toBeGreaterThanOrEqual(22);
  expect(await height(select)).toBeLessThanOrEqual(30);
  expect(isGrey(await colourOf(select, "background-color"))).toBe(true);
  // A button: neutral fill, a hairline, the control's radius.
  const button = page.getByRole("button", { name: "New widget", exact: true });
  expect(isGrey(await colourOf(button, "background-color"))).toBe(true);
  expect(Number.parseFloat(await style(button, "border-top-left-radius"))).toBeGreaterThan(0);
});

test("the start screen's toolbar row is the window's ground, not a band, in dark as in light", async ({ page }) => {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("./");
    await expect(openFolder(page)).toBeVisible();
    expect(await style(page.locator(".window--start .window-toolbar"), "background-color")).toBe("rgba(0, 0, 0, 0)");
  }
});

test("Skip to content focuses the view's content and leaves the route alone", async ({ page }) => {
  await openExample(page);
  await page.goto("./#/screens/trip.timeline");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Timeline");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await skip.focus();
  await expect(skip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/screens\/trip\.timeline$/);
  await expect(page.locator("#main")).toBeFocused();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Timeline");
});

test("after Close Project with the sidebar hidden, the start screen shows Recent, and on a narrow window shows it from the toolbar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await openExampleGallery(page);
  await page.getByRole("complementary", { name: "Navigator" }).getByRole("button", { name: "Hide sidebar" }).click();
  const menu = await projectMenu(page);
  await menu.getByRole("menuitem", { name: /Close Project/ }).click();
  await expect(page.getByRole("button", { name: "Open Example Project" })).toBeVisible();
  // The hidden navigator was the project's: the start screen's sidebar, Recent, shows on a wide window.
  const recent = page.getByRole("complementary", { name: "Recent projects" });
  await expect(recent).toBeVisible();
  await expect(page.getByRole("button", { name: "Show sidebar" })).toHaveCount(0);
  // On a narrow window it starts hidden, as a project's does, and the toolbar shows and hides it.
  await page.setViewportSize({ width: 800, height: 700 });
  await expect(recent).toBeHidden();
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(recent).toBeVisible();
  await recent.getByRole("button", { name: "Hide sidebar" }).click();
  await expect(recent).toBeHidden();
  await expect(page.getByRole("button", { name: "Show sidebar" })).toBeVisible();
  // A project opened while it covers the window is not opened behind it.
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await page.getByRole("button", { name: "Open Example Project" }).click();
  await expect(page.getByRole("link", { name: /^Lint:/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("complementary", { name: "Navigator" })).toBeHidden();
});

test("on a narrow window the sidebar starts hidden, so the project menu is not under it, and shows from the toolbar", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 700 });
  await openExampleGallery(page);
  const sidebar = page.getByRole("complementary", { name: "Navigator" });
  await expect(sidebar).toBeHidden();
  const menu = await projectMenu(page);
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  // Each crossing of the breakpoint is seen before the next: WebKit tells
  // the page of a media query's change at its next frame, so a crossing back
  // before then is no change at all.
  await page.setViewportSize({ width: 1280, height: 700 });
  await expect(sidebar).toBeVisible();
  await page.setViewportSize({ width: 800, height: 700 });
  await expect(sidebar).toBeHidden();
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(sidebar).toBeVisible();
});

test("the compact toolbar keeps project views and lint within reach", async ({ page }) => {
  await openExampleGallery(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const view = page.getByRole("combobox", { name: "Project view", exact: true });
  await expect(view).toBeVisible();
  await view.selectOption({ label: "App map" });
  await expect(page).toHaveURL(/#\/map/);
  await expect(view).toHaveValue("App map");
  await expect(page.getByRole("banner").getByRole("link", { name: /^Lint:/ })).toBeInViewport();
  await page.setViewportSize({ width: 1440, height: 844 });
  await expect(view).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Project", exact: true }).getByRole("link", { name: "App map" })).toHaveAttribute("aria-current", "page");
});
