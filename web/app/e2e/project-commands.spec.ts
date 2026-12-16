// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { join } from "node:path";
import { tmpdir } from "node:os";
import type { Page } from "@playwright/test";
import { expect, test } from "./test.ts";
import { cspViolations, expectNoAxeViolations, openFilesGallery } from "./helpers.ts";
import { travelApp } from "./fixtures/travel-app.ts";
import type { E2EHook } from "../src/e2e-hook.ts";
import type { ProjectCommandOutput } from "../src/host/project-commands.ts";

const success: ProjectCommandOutput = { success: true, code: 0, stdout: "Original CLI output <script>unsafe()</script>", stderr: "", truncated: false, cancelled: false, timedOut: false };
async function fixture(page: Page, output = success, hold = false) {
  await page.goto("./");
  await page.waitForFunction(() => "__starboardE2E" in globalThis);
  await page.evaluate(async ({ files, output, hold }) => {
    await (globalThis as unknown as { __starboardE2E: E2EHook }).__starboardE2E.openCommandFixture(files, output, hold);
  }, { files: travelApp(), output, hold });
}
async function menu(page: Page, name: string) {
  await page.locator(".project-menu > .toolbar__title").click();
  // Wait for the menu's own initial focus before choosing a later entry.
  await expect(page.getByRole("menuitem").first()).toBeFocused();
  const item = page.getByRole("menuitem", { name, exact: true });
  await item.focus(); await expect(item).toBeFocused(); await page.keyboard.press("Enter");
}
async function calls(page: Page) { return page.evaluate(() => (globalThis as unknown as { __starboardE2E: E2EHook }).__starboardE2E.commandCalls()); }
function health(page: Page) {
  const csp = cspViolations(page); const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error" || message.type() === "warning") errors.push(message.text()); });
  return async () => {
    const expectedUrl = new URL(test.info().project.use.baseURL ?? "");
    const currentUrl = new URL(page.url());
    expect(currentUrl.origin).toBe(expectedUrl.origin);
    expect(currentUrl.pathname).toBe(expectedUrl.pathname);
    await expect(page).toHaveTitle(/Starboard/);
    await expectNoAxeViolations(page);
    await expect(page.locator("vite-error-overlay")).toHaveCount(0);
    expect(csp).toEqual([]); expect(errors).toEqual([]);
  };
}

test("Capture runs the native port, renders escaped diagnostics and cancels without closing busy work", async ({ page }) => {
  const healthy = health(page); await fixture(page, success, true);
  await menu(page, "Capture Screens…");
  const dialog = page.getByRole("dialog", { name: "Capture Screens", exact: true });
  await expect(dialog).toBeVisible(); await healthy();
  await dialog.getByRole("button", { name: "Capture Screens", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("Running command…");
  await page.keyboard.press("Escape"); await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel Operation" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Command cancelled");
  await expect(dialog.getByLabel("Standard output")).toContainText("<script>unsafe()</script>");
  expect(await calls(page)).toEqual([{ kind: "capture" }]);
  await healthy(); await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.locator(".project-menu > .toolbar__title")).toBeFocused();
});

test("Base supports status, fetch, vendor and a preview bound to the exact target", async ({ page }) => {
  const healthy = health(page); await fixture(page); await menu(page, "Base…");
  const dialog = page.getByRole("dialog", { name: "Base", exact: true });
  for (const name of ["Status", "Fetch", "Vendor"]) {
    await dialog.getByRole("button", { name, exact: true }).click();
    await expect(dialog.getByLabel("Standard output")).toBeVisible();
  }
  const target = dialog.getByLabel("Target commit"); const apply = dialog.getByRole("button", { name: "Apply Update" });
  await target.fill("HEAD"); await expect(dialog.getByRole("button", { name: "Preview Update" })).toBeDisabled();
  await target.fill("a".repeat(40)); await expect(apply).toBeDisabled();
  await dialog.getByRole("button", { name: "Preview Update" }).click(); await expect(apply).toBeEnabled();
  await target.fill("b".repeat(40)); await expect(apply).toBeDisabled();
  await target.fill("a".repeat(40)); await expect(apply).toBeEnabled(); await apply.click(); await expect(apply).toBeDisabled();
  expect((await calls(page)).map(action => action.kind)).toEqual(["base-status", "base-fetch", "base-vendor", "base-update", "base-update"]);
  await healthy(); await page.keyboard.press("Escape"); await expect(dialog).toBeHidden();
});

test("Skills previews the selected agents before installation at desktop and narrow widths", async ({ page, browserName }) => {
  const healthy = health(page); await fixture(page); await menu(page, "Set Up Agent Skills…");
  const dialog = page.getByRole("dialog", { name: "Set Up Agent Skills", exact: true });
  const install = dialog.getByRole("button", { name: "Install Skills" });
  await expect(install).toBeDisabled(); await dialog.getByLabel("Codex", { exact: true }).check();
  await dialog.getByRole("button", { name: "Preview Installation" }).click(); await expect(install).toBeEnabled();
  await dialog.getByLabel("Cursor", { exact: true }).check(); await expect(install).toBeDisabled();
  await dialog.getByRole("button", { name: "Preview Installation" }).click(); await expect(install).toBeEnabled();
  await healthy();
  if (browserName === "chromium") await page.screenshot({ path: join(tmpdir(), "starboard-134-command-skills-desktop.png"), caret: "initial" });
  await page.setViewportSize({ width: 390, height: 844 }); await expect(dialog).toBeInViewport(); await healthy();
  if (browserName === "chromium") await page.screenshot({ path: join(tmpdir(), "starboard-134-command-skills-mobile.png"), caret: "initial" });
  await install.click(); await expect(install).toBeDisabled();
  expect((await calls(page)).at(-1)).toEqual({ kind: "skills", agents: ["codex", "cursor"], preview: false });
});

test("failures preserve original output, exit status and truncation with recovery advice", async ({ page, browserName }) => {
  const stderr = "Original capture failure: " + "x".repeat(4_096);
  const healthy = health(page); await fixture(page, { ...success, success: false, code: 9, stderr, truncated: true });
  await menu(page, "Capture Screens…"); const dialog = page.getByRole("dialog", { name: "Capture Screens", exact: true });
  await dialog.getByRole("button", { name: "Capture Screens", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Original capture failure");
  await expect(dialog.getByRole("alert")).toContainText("retry");
  await expect(dialog).toContainText("Failed (exit 9) · Output truncated");
  await expect(dialog.getByLabel("Diagnostics")).toContainText("Original capture failure:");
  expect(await dialog.getByLabel("Diagnostics").evaluate(element => element.textContent?.length)).toBe(stderr.length);
  expect(await dialog.getByRole("alert").evaluate(element => element.textContent?.length)).toBeLessThan(800);
  for (const [label, viewport] of [["desktop", { width: 1280, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    expect(await dialog.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await healthy();
    if (browserName === "chromium") await page.screenshot({ path: join(tmpdir(), "starboard-134-command-diagnostics-" + label + ".png"), caret: "initial" });
  }
});

test("ordinary browser projects do not advertise native execution", async ({ page }) => {
  const healthy = health(page); await page.goto("./"); await openFilesGallery(page, travelApp());
  await page.locator(".project-menu > .toolbar__title").click();
  for (const name of ["Capture Screens…", "Base…", "Set Up Agent Skills…"]) await expect(page.getByRole("menuitem", { name, exact: true })).toHaveCount(0);
  await healthy();
});
