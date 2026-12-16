// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { E2EHook } from "../src/e2e-hook.ts";
import { FLOW, travelApp } from "./fixtures/travel-app.ts";
import { hostFiles, openFiles, REGISTRY } from "./helpers.ts";
import { expect, test } from "./test.ts";

test("desktop property edits preview without writing, then save the source and wireframes", async ({ page }) => {
  await page.goto("./");
  await openFiles(page, travelApp(), "travel-app");
  await page.evaluate(() => {
    const hook = (globalThis as unknown as { __starboardE2E: E2EHook }).__starboardE2E;
    hook.desktopWorkspace();
    location.hash = "#/screens/auth.sign-in";
  });

  const navigator = page.getByRole("complementary", { name: "Navigator" });
  const outline = navigator.getByRole("tree");
  await expect(outline).toBeVisible({ timeout: 20_000 });
  await navigator.getByRole("searchbox", { name: "Filter nodes" }).fill("email");
  await outline.getByRole("treeitem", { name: /email/ }).click();
  const label = page.getByRole("textbox", { name: "Label", exact: true });
  await expect(label).toBeVisible();
  const before = await hostFiles(page);
  await label.fill("Work email");
  await expect(label).toBeFocused();

  const save = page.getByRole("button", { name: "Save Changes" });
  await expect(save).toBeEnabled();
  expect((await hostFiles(page))[REGISTRY]).toBe(before[REGISTRY]);
  const add = navigator.getByRole("button", { name: "Add region" });
  await expect(add).toBeDisabled();
  await expect(page.getByRole("button", { name: /Fix \d+ automatically/ })).toBeDisabled();
  await expect(navigator.getByText("Save or discard the draft to change the layout.")).toBeVisible();
  await page.keyboard.press("Meta+Shift+s");
  await expect(page.getByRole("region", { name: "Source diff" })).toContainText("Work email");
  await label.fill("Work email address");
  await page.keyboard.press("Meta+s");

  const svg = Object.keys(before).find(name => name.endsWith("/auth.sign-in.phone.svg"));
  if (!svg) throw new Error("The travel fixture must contain a generated phone wireframe.");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("Work email address");
  await expect.poll(async () => (await hostFiles(page))[svg]).toContain("Work email address");
  await expect(save).toHaveCount(0);
  await expect(add).toBeEnabled();
});

test("desktop Save Changes uses the current valid title and rejects an empty field", async ({ page }) => {
  await page.goto("./");
  await openFiles(page, travelApp(), "travel-app");
  await page.evaluate(() => {
    const hook = (globalThis as unknown as { __starboardE2E: E2EHook }).__starboardE2E;
    hook.desktopWorkspace();
    location.hash = "#/screens/auth.sign-in";
  });
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  await expect(title).toBeVisible();
  const saved = (await hostFiles(page))[REGISTRY];
  const save = page.getByRole("button", { name: "Save Changes" });
  await title.fill("Intermediate title");
  await expect(save).toBeEnabled();
  await title.fill("   ");
  await expect(save).toBeDisabled();
  await expect(page.getByText("Enter a screen title before saving.", { exact: false })).toBeVisible();
  await page.keyboard.press("Meta+s");
  expect((await hostFiles(page))[REGISTRY]).toBe(saved);
  await title.blur();
  await expect(title).toHaveValue("");
  await title.fill("Final screen title");
  await page.keyboard.press("Meta+s");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("Final screen title");
});

test("desktop App map fits the project and exposes the overview, zoom, and accessible table", async ({ page }) => {
  await page.goto("./");
  await openFiles(page, travelApp(), "travel-app");
  await page.evaluate(() => {
    const hook = (globalThis as unknown as { __starboardE2E: E2EHook }).__starboardE2E;
    hook.desktopWorkspace();
    location.hash = "#/map";
  });

  const tools = page.getByRole("complementary", { name: "Map tools" });
  const overview = tools.getByRole("button", { name: "Pan map from overview" });
  const viewport = overview.locator(".studio-map-overview__viewport");
  await expect(viewport).toBeVisible({ timeout: 20_000 });
  const fitWidth = Number(await viewport.getAttribute("width"));
  const zoom = tools.getByRole("slider", { name: "Map zoom level" });
  await zoom.press("End");
  await expect(zoom).toHaveAttribute("aria-valuetext", "200%");
  await expect.poll(async () => Number(await viewport.getAttribute("width"))).toBeLessThan(fitWidth);
  await overview.focus();
  await overview.press("ArrowRight");
  await expect.poll(async () => Number(await viewport.getAttribute("x"))).toBeGreaterThan(0);

  await tools.getByText("Legend", { exact: true }).click();
  await expect(tools.getByText("Two-way (tabs)")).toBeVisible();
  await tools.getByText("Legend", { exact: true }).click();
  await tools.getByText("Table view", { exact: true }).click();
  await expect(tools.getByRole("table")).toBeVisible();
});

test("desktop Problems reports the flow preview error alongside its source finding", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("./");
  const files = travelApp();
  files[FLOW] = (files[FLOW] ?? "").replace('timeline["@trip.timeline"]', 'timeline[');
  await openFiles(page, files, "travel-app");
  await page.evaluate(() => {
    const hook = (globalThis as unknown as { __starboardE2E: E2EHook }).__starboardE2E;
    hook.desktopWorkspace();
    location.hash = "#/flows/add-activity/edit";
  });
  await expect(page.getByRole("link", { name: /Flow diagram preview unavailable/ })).toContainText("1 preview error");
  const titlebarSurface = await page.locator(".studio-titlebar").evaluate(el => getComputedStyle(el).backgroundColor);
  await expect(page.locator(".window-toolbar")).toHaveCSS("background-color", titlebarSurface);
  const findings = page.getByRole("region", { name: "Findings in this file" });
  await findings.getByRole("button", { name: /Line \d+/ }).click();
  await expect(page.locator(".cm-content")).toBeFocused();
});

test("desktop Fit keeps the portrait wireframe above the controls in Screens and Walkthrough", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto("./");
  await openFiles(page, travelApp(), "travel-app");
  await page.evaluate(() => {
    const hook = (globalThis as unknown as { __starboardE2E: E2EHook }).__starboardE2E;
    hook.desktopWorkspace();
    location.hash = "#/screens/trip.timeline";
  });
  const image = page.getByRole("img", { name: "Wireframe of trip.timeline on phone" });
  const controls = page.locator(".studio-viewport");
  await expect(image).toBeVisible({ timeout: 20_000 });
  const editorImage = await image.boundingBox();
  const editorControls = await controls.boundingBox();
  if (!editorImage || !editorControls) throw new Error("The desktop canvas and its controls must be rendered.");
  expect(editorImage.width).toBeGreaterThan(180);
  expect(editorImage.y + editorImage.height).toBeLessThanOrEqual(editorControls.y);

  await page.evaluate(() => { location.hash = "#/flows/add-activity/walk"; });
  const walkthrough = page.getByRole("region", { name: "Current step" });
  const phone = walkthrough.getByRole("img", { name: /Wireframe of trip.timeline on phone/ });
  await expect(phone).toBeVisible();
  const walkthroughImage = await phone.boundingBox();
  if (!walkthroughImage) throw new Error("The walkthrough wireframe must be rendered.");
  expect(walkthroughImage.width).toBeGreaterThan(160);
  expect(walkthroughImage.y + walkthroughImage.height).toBeLessThanOrEqual(860);
});
