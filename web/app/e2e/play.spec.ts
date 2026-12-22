// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Play: the example project's screens as a prototype, from the screen
// editor's Play link: a region's to goes to its screen, Back returns, and
// the list of what can be done acts too. axe finds nothing.

import { expect, test } from "./test.ts";
import { travelApp } from "./fixtures/travel-app.ts";
import { expectNoAxeViolations, openExample, openFiles, pickScreen, REGISTRY } from "./helpers.ts";

test("plays the screens from the editor: tap a region, go back, act from the list", async ({ page }) => {
  await openExample(page);
  await pickScreen(page, "auth.sign-in");
  await page.getByRole("link", { name: "Play", exact: true }).click();
  await expect(page).toHaveURL(/#\/play\/auth\.sign-in$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Play · Sign in");
  await expect(page.getByRole("img", { name: "Sign in on phone" })).toBeVisible();

  await page.getByRole("button", { name: "Sign in: go to home.trips" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Play · Your trips");
  await expect(page).toHaveURL(/#\/play\/home\.trips$/);
  await expect(page.getByRole("status").filter({ hasText: "Your trips" })).toBeVisible();

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Play · Sign in");
  await expect(page.getByRole("button", { name: "Back", exact: true })).toBeDisabled();

  const list = page.getByRole("region", { name: "On this screen" });
  await list.getByRole("button", { name: /Create an account instead Tap go to auth\.sign-up/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Play · Create an account");

  await page.getByRole("button", { name: "Restart" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Play · Sign in");

  await expectNoAxeViolations(page);
  await page.getByRole("link", { name: "Edit screen" }).click();
  await expect(page).toHaveURL(/#\/screens\/auth\.sign-in$/);
});

test("a screen Play does not know says so", async ({ page }) => {
  await openExample(page);
  await page.evaluate(() => { location.hash = "#/play/no.where"; });
  await expect(page.getByText("There is no screen no.where in this project to play from.")).toBeVisible();
});

// A design system whose push transition runs long enough to be caught running, with no reduced motion mode.
const TOKENS = JSON.stringify({
  version: 1,
  modes: {},
  tokens: { push: { type: "transition", value: { duration: { value: 5, unit: "s" }, delay: { value: 0, unit: "ms" }, timingFunction: [0.2, 0, 0, 1] } } },
});

test("a link's transition token animates the change, and Reduce motion cuts when the design system has no reduced mode", async ({ page }) => {
  const files = travelApp();
  files["starboard.yaml"] = `${files["starboard.yaml"] ?? ""}design:\n  path: brand\n  contract: tokens.json\n`;
  files["brand/tokens.json"] = TOKENS;
  files[REGISTRY] = (files[REGISTRY] ?? "").replace("label: Sign in, to: home.trips}", "label: Sign in, to: home.trips, transition: \"@token:push\"}");
  await page.goto("./");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openFiles(page, files, "travel-app");
  await page.evaluate(() => { location.hash = "#/play/auth.sign-in"; });
  await expect(page.getByRole("checkbox", { name: "Reduce motion" })).not.toBeChecked();
  await page.getByRole("button", { name: "Sign in: go to home.trips" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Play · Your trips");
  await expect.poll(() => page.evaluate(() => document.getAnimations().map((a) => (a.effect as KeyframeEffect).getTiming().duration))).toContain(5000);

  await page.getByRole("button", { name: "Restart" }).click();
  await page.evaluate(() => { for (const a of document.getAnimations()) a.cancel(); });
  await page.getByRole("checkbox", { name: "Reduce motion" }).check();
  await page.getByRole("button", { name: "Sign in: go to home.trips" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Play · Your trips");
  await expect(page.getByRole("img", { name: "Your trips on phone" })).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("an after: link to its own screen fires again from each frame it enters", async ({ page }) => {
  const files = travelApp();
  files[REGISTRY] = (files[REGISTRY] ?? "").replace("label: Sign in, to: home.trips}", "label: Sign in, to: home.trips, on: [{trigger: \"after:1s\", to: auth.sign-in}]}");
  await page.clock.install();
  await page.goto("./");
  await openFiles(page, files, "travel-app");
  await page.evaluate(() => { location.hash = "#/play/auth.sign-in"; });
  const back = page.getByRole("button", { name: "Back", exact: true });
  await expect(page.getByRole("img", { name: "Sign in on phone" })).toBeVisible();
  await expect(back).toBeDisabled();
  await page.clock.runFor(1100);
  await expect(back).toBeEnabled();
  await expect(page.getByRole("img", { name: "Sign in on phone" })).toBeVisible();
  // The second frame shows the same screen and state; its own timer still runs, putting a third frame on the stack.
  await page.clock.runFor(1100);
  await back.click();
  await expect(back).toBeEnabled();
});

test("a link to the same screen and state still plays its transition", async ({ page }) => {
  const files = travelApp();
  files["starboard.yaml"] = `${files["starboard.yaml"] ?? ""}design:\n  path: brand\n  contract: tokens.json\n`;
  files["brand/tokens.json"] = TOKENS;
  files[REGISTRY] = (files[REGISTRY] ?? "").replace("label: Sign in, to: home.trips}", "label: Sign in, to: auth.sign-in, transition: \"@token:push\"}");
  await page.goto("./");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openFiles(page, files, "travel-app");
  await page.evaluate(() => { location.hash = "#/play/auth.sign-in"; });
  await expect(page.getByRole("img", { name: "Sign in on phone" })).toBeVisible();
  await page.getByRole("button", { name: "Sign in: go to auth.sign-in" }).click();
  await expect(page.getByRole("button", { name: "Back", exact: true })).toBeEnabled();
  await expect.poll(() => page.evaluate(() => document.getAnimations().map((a) => (a.effect as KeyframeEffect).getTiming().duration))).toContain(5000);
});

test("an after: trigger naming a duration token fires after the token's value", async ({ page }) => {
  const files = travelApp();
  files["starboard.yaml"] = `${files["starboard.yaml"] ?? ""}design:\n  path: brand\n  contract: tokens.json\n`;
  files["brand/tokens.json"] = JSON.stringify({ version: 1, modes: {}, tokens: { breath: { type: "duration", value: { value: 3, unit: "s" } } } });
  files[REGISTRY] = (files[REGISTRY] ?? "").replace("label: Sign in, to: home.trips}", "label: Sign in, to: home.trips, on: [{trigger: \"after:breath\", to: auth.sign-up}]}");
  await page.clock.install();
  await page.goto("./");
  await openFiles(page, files, "travel-app");
  await page.evaluate(() => { location.hash = "#/play/auth.sign-in"; });
  await expect(page.getByRole("img", { name: "Sign in on phone" })).toBeVisible();
  await page.clock.runFor(2000);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Play · Sign in");
  await page.clock.runFor(1500);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Play · Create an account");
});
