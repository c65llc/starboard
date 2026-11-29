// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The gallery, the home a project opens to, on the example project: the
// Flows row, then a row of screen cards per area in config order, each card
// core's wireframe as an image; one Tab stop for the cards and the arrow
// keys between them; the Screens list's filter; a screen with errors, and
// one on no platform, shown on their own cards while the others draw.

import type { Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { travelApp } from "./fixtures/travel-app.ts";
import { cspViolations, expectNoAxeViolations, openExampleGallery, openFilesGallery, REGISTRY } from "./helpers.ts";

const AREAS = ["auth", "home", "trip", "activity", "sharing", "settings"];

const cards = (page: Page) => page.getByRole("region", { name: "Screens" }).getByRole("link");
const card = (page: Page, id: string) => page.locator(`a.gallery-card[data-id="${id}"]`);

test("lands on the gallery: the Flows row, then the areas in config order, each card a wireframe; axe finds nothing", async ({ page }) => {
  const csp = cspViolations(page);
  await openExampleGallery(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gallery");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Flows", ...AREAS]);

  const flows = page.getByRole("region", { name: "Flows" });
  await expect(flows.getByRole("listitem")).toHaveCount(8);
  const walk = flows.getByRole("link", { name: "Walk through Add an activity" });
  await expect(walk).toHaveAttribute("href", "#/flows/add-activity/walk");
  await expect(flows.getByRole("listitem").filter({ hasText: "Add an activity" })).toContainText(/\d+ steps?/);

  // Every card of the example: title, ID, then the status as StatusPills reads it.
  await expect(cards(page)).toHaveCount(21);
  const signIn = card(page, "auth.sign-in");
  await expect(signIn).toHaveAccessibleName("Sign in auth.sign-in shipped push");
  await expect(signIn).toHaveAttribute("href", "#/screens/auth.sign-in");
  const img = signIn.locator("img");
  await expect(img).toBeVisible({ timeout: 30_000 });
  expect((await img.getAttribute("src"))?.startsWith("data:image/svg+xml,")).toBe(true);
  expect(await page.locator("main svg").count()).toBe(0); // never inlined
  // A proposed screen's card is drawn dashed.
  await expect(card(page, "trip.packing")).toHaveAttribute("data-proposed", "true");
  await expect(card(page, "trip.packing")).toHaveCSS("border-top-style", "dashed");

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("a card opens its screen", async ({ page }) => {
  await openExampleGallery(page);
  await card(page, "trip.timeline").click();
  await expect(page).toHaveURL(/#\/screens\/trip\.timeline$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Timeline");
});

test("the cards are one Tab stop; the arrow keys move across and between rows, and Enter opens a card", async ({ page }) => {
  await openExampleGallery(page);
  await expect(cards(page)).toHaveCount(21);
  const stops = await cards(page).evaluateAll((els) => els.filter((e) => e.getAttribute("tabindex") !== "-1").length);
  expect(stops).toBe(1);

  // From the last flow's Walk through, Tab reaches the cards' one stop.
  await page.getByRole("region", { name: "Flows" }).getByRole("link").last().focus();
  await page.keyboard.press("Tab");
  await expect(card(page, "auth.sign-in")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(card(page, "auth.sign-up")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(card(page, "auth.sign-in")).toBeFocused();
  // The last card of a row leads on to the first of the next.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(card(page, "home.new-trip")).toBeFocused();
  // Down goes to the row below, Up back.
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".gallery-card:focus")).toHaveAttribute("data-id", /^trip\./);
  await page.keyboard.press("ArrowUp");
  await expect(page.locator(".gallery-card:focus")).toHaveAttribute("data-id", /^home\./);
  await page.keyboard.press("End");
  await expect(card(page, "settings.main")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(card(page, "auth.sign-in")).toBeFocused();

  // The focused card is now the one Tab stop: Shift+Tab leaves, Tab comes back to it.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(card(page, "auth.sign-up")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/screens\/auth\.sign-up$/);
});

test("the Flows row is one strip that scrolls sideways, one Tab stop whose arrows move between flows", async ({ page }) => {
  await openExampleGallery(page);
  const flows = page.getByRole("region", { name: "Flows" });
  const walks = flows.getByRole("link");
  await expect(walks).toHaveCount(8);
  // Never wraps: every flow on one line, the strip scrolling sideways.
  const tops = await flows.getByRole("listitem").evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().top)))]);
  expect(tops).toHaveLength(1);
  const strip = page.locator(".gallery-strip");
  expect(await strip.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  const stops = await walks.evaluateAll((els) => els.filter((e) => e.getAttribute("tabindex") !== "-1").length);
  expect(stops).toBe(1);

  await page.getByRole("searchbox", { name: "Filter screens" }).focus();
  await page.keyboard.press("Tab");
  await expect(walks.first()).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(walks.nth(1)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(walks.first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(walks.last()).toBeFocused();
  // The last flow scrolled into the strip's view.
  expect(await strip.evaluate((e) => e.scrollLeft)).toBeGreaterThan(0);
  // Tab leaves the strip for the cards' one stop.
  await page.keyboard.press("Tab");
  await expect(card(page, "auth.sign-in")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(walks.last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(walks.first()).toBeFocused();
  const href = await walks.first().getAttribute("href");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`${(href ?? "").replace(/[/#]/g, "\\$&")}$`));
});

test("the filter narrows the cards, as the Screens list's does", async ({ page }) => {
  await openExampleGallery(page);
  const filter = page.getByRole("searchbox", { name: "Filter screens" });
  await filter.fill("status:proposed");
  await expect(cards(page)).toHaveCount(2);
  await expect(card(page, "trip.packing")).toBeVisible();
  await filter.fill("sign");
  await expect(cards(page)).toHaveCount(2);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Flows", "auth"]);
  await filter.fill("zzz");
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByText("No screens match the filter.")).toBeVisible();
  await filter.fill("");
  await expect(cards(page)).toHaveCount(21);
});

test("a screen with errors shows them on its card while every other card draws", async ({ page }) => {
  const files = travelApp();
  const registry = files[REGISTRY] ?? "";
  files[REGISTRY] = registry.replace("{region: map, kind: map, label: Activities on the map}", "{region: map, kind: no-such-kind, label: Activities on the map}");
  expect(files[REGISTRY]).not.toBe(registry);
  await page.goto("./");
  await openFilesGallery(page, files, "broken");
  const broken = card(page, "trip.map");
  await expect(broken).toHaveAccessibleName(/^Trip map trip\.map shipped tab error$/);
  await expect(broken).toHaveAttribute("data-errors", "true");
  await expect(broken.locator(".gallery-card__error")).toHaveText("error");
  // Each other card scrolled into view draws its wireframe.
  for (const id of ["auth.sign-in", "trip.timeline", "trip.checklist", "settings.main"]) {
    const c = card(page, id);
    await c.scrollIntoViewIfNeeded();
    await expect(c.locator("img")).toBeVisible({ timeout: 30_000 });
    await expect(c).toHaveAttribute("data-errors", "false");
  }
});

test("a screen on no platform says it has no form factor to draw", async ({ page }) => {
  const files = travelApp();
  const registry = files[REGISTRY] ?? "";
  files[REGISTRY] = registry.replace("    platforms: [ios, android]\n", "    platforms: [watchos]\n");
  expect(files[REGISTRY]).not.toBe(registry);
  await page.goto("./");
  await openFilesGallery(page, files, "no-platform");
  const account = card(page, "settings.account");
  await account.scrollIntoViewIfNeeded();
  await expect(account).toContainText("no form factor to draw");
  await expect(account).toHaveAccessibleDescription(/no form factor to draw/);
  await expect(account.locator("img")).toHaveCount(0);
  const main = card(page, "settings.main");
  await expect(main.locator("img")).toBeVisible({ timeout: 30_000 });
});

test("with no screens, the gallery offers New screen", async ({ page }) => {
  const files = Object.fromEntries(Object.entries(travelApp()).filter(([path]) => !path.startsWith("docs/flows/flows/")));
  files[REGISTRY] = "screens: {}\n";
  await page.goto("./");
  await openFilesGallery(page, files, "empty");
  await expect(page.getByText("No screens yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "New screen" })).toBeVisible();
});
