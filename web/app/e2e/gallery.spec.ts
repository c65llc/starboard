// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The gallery, the home a project opens to, on the example project: the
// Flows row, then a row of screen cards per area in config order, each card
// core's wireframe as an image; one Tab stop for the cards and the arrow
// keys between them; the Screens list's filter; a screen with errors, and
// one on no platform, shown on their own cards while the others draw; an
// area whose name has spaces; and a screen changed on disk, which redraws
// its own card alone (Review Focus 4).

import type { Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { travelApp } from "./fixtures/travel-app.ts";
import { cspViolations, expectNoAxeViolations, hostFiles, openExampleGallery, openFilesGallery, putFile, REGISTRY } from "./helpers.ts";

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
  await expect(signIn).toHaveAccessibleName("Sign in auth.sign-in shipped · Opens on top");
  await expect(signIn).toHaveAttribute("href", "#/screens/auth.sign-in");
  const img = signIn.locator("img");
  await expect(img).toBeVisible({ timeout: 30_000 });
  expect((await img.getAttribute("src"))?.startsWith("data:image/svg+xml,")).toBe(true);
  expect(await page.locator("main svg:not(.icon)").count()).toBe(0); // never inlined (the glyphs are the chrome's icons)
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

  // The filter is in the sidebar, before the toolbar: reach the strip back from the cards' stop.
  await card(page, "auth.sign-in").focus();
  await page.keyboard.press("Shift+Tab");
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
  await expect(broken).toHaveAccessibleName(/^Trip map trip\.map shipped · Tab error$/);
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

test("an area whose name has spaces labels its section, and axe finds nothing", async ({ page }) => {
  const files = travelApp();
  const registry = files[REGISTRY] ?? "";
  files[REGISTRY] = registry.replaceAll("    area: trip\n", "    area: Trip planning\n");
  files["starboard.yaml"] = (files["starboard.yaml"] ?? "").replace("areas: [auth, home, trip,", "areas: [auth, home, Trip planning,");
  expect(files[REGISTRY]).not.toBe(registry);
  await page.goto("./");
  await openFilesGallery(page, files, "spaced-area");
  const section = page.getByRole("region", { name: "Trip planning" });
  await expect(section).toBeVisible();
  await expect(section.locator("a.gallery-card").first()).toHaveAttribute("data-id", /^trip\./);
  await expectNoAxeViolations(page);
});

test("a screen changed on disk redraws its own card alone, even when a line added above moves every screen", async ({ page }) => {
  await page.goto("./");
  await page.waitForFunction(() => "__starboardE2E" in globalThis);
  await page.evaluate(() => {
    (globalThis as unknown as { __starboardThumbsAsked: number }).__starboardThumbsAsked = 0;
  });
  await openFilesGallery(page, travelApp(), "redraw");
  const asked = () => page.evaluate(() => (globalThis as unknown as { __starboardThumbsAsked: number }).__starboardThumbsAsked);
  const src = (id: string) => card(page, id).locator("img").getAttribute("src");
  const settled = async () => {
    // The gallery has stopped asking: the same count twice, half a second apart.
    let last = -1;
    await expect
      .poll(async () => {
        const now = await asked();
        const steady = now === last;
        last = now;
        return steady;
      }, { intervals: [500], timeout: 30_000 })
      .toBe(true);
    return last;
  };
  for (const id of ["auth.sign-in", "auth.sign-up"]) await expect(card(page, id).locator("img")).toBeVisible({ timeout: 30_000 });
  const before = await settled();
  const signIn = await src("auth.sign-in");
  const signUp = await src("auth.sign-up");

  // One screen's label changes on disk; the app reads it on focus.
  const registry = (await hostFiles(page))[REGISTRY] ?? "";
  const edited = registry.replace("label: Forgot password}", "label: Reset my password}");
  expect(edited).not.toBe(registry);
  await putFile(page, REGISTRY, edited);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => src("auth.sign-in"), { timeout: 30_000 }).not.toBe(signIn);
  expect(await src("auth.sign-up")).toBe(signUp);
  const once = await settled();
  expect(once - before).toBe(1);
  const signIn2 = await src("auth.sign-in");

  // A line added above both, and a change to the second: only it redraws.
  const moved = `# A note above every screen.\n${edited.replace("label: I have an account,", "label: I already have an account,")}`;
  await putFile(page, REGISTRY, moved);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => src("auth.sign-up"), { timeout: 30_000 }).not.toBe(signUp);
  expect(await src("auth.sign-in")).toBe(signIn2);
  expect((await settled()) - once).toBe(1);
});
