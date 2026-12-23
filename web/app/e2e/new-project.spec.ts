// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { join } from "node:path";
import { tmpdir } from "node:os";
import { createNodeCore } from "@c65llc/starboard-core/node";
import type { Page } from "@playwright/test";
import type { DirHandle } from "../src/host/fsaccess.ts";
import { expect, test } from "./test.ts";
import { cspViolations, expectNoAxeViolations, openFiles } from "./helpers.ts";
import { travelApp } from "./fixtures/travel-app.ts";

function health(page: Page) {
  const csp = cspViolations(page);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error" || message.type() === "warning") errors.push(message.text()); });
  return async () => {
    await expectNoAxeViolations(page);
    await expect(page.locator("vite-error-overlay")).toHaveCount(0);
    expect(csp).toEqual([]);
    expect(errors).toEqual([]);
  };
}

async function picker(page: Page, occupied = false) {
  await page.addInitScript((occupied) => {
    const state = { calls: 0, cancel: false };
    (globalThis as unknown as { __projectPicker: typeof state }).__projectPicker = state;
    Object.defineProperty(globalThis, "showDirectoryPicker", { configurable: true, value: async () => {
      state.calls++;
      if (state.cancel) throw new DOMException("cancelled", "AbortError");
      const root = await navigator.storage.getDirectory();
      const directory = await root.getDirectoryHandle("created-project", { create: true });
      if (occupied) {
        const file = await directory.getFileHandle(".keep", { create: true });
        const stream = await file.createWritable();
        await stream.write("keep");
        await stream.close();
      }
      return directory;
    } });
  }, occupied);
}

async function destination(page: Page): Promise<Record<string, string>> {
  return page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle("created-project") as unknown as DirHandle;
    const files: Record<string, string> = {};
    async function walk(dir: DirHandle, prefix: string) {
      for await (const entry of dir.values()) {
        const path = prefix + entry.name;
        if (entry.kind === "directory") await walk(entry, path + "/");
        else files[path] = await (await entry.getFile()).text();
      }
    }
    await walk(directory, "");
    return files;
  });
}

test("creates from the start sidebar in a real empty browser folder", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Folder creation requires the File System Access API; other browsers have explicit unavailable-flow coverage.");
  await picker(page);
  const healthy = health(page);
  await page.goto("./");
  await expect(page).toHaveTitle("Starboard");
  const start = page.getByRole("button", { name: "New Project…", exact: true });
  await expect(start).toBeVisible();
  await start.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Platforms", { exact: true })).toBeFocused();
  await healthy();
  await page.screenshot({ path: join(tmpdir(), "starboard-134-new-project-dialog-desktop.png"), caret: "initial" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toBeInViewport();
  await healthy();
  await page.screenshot({ path: join(tmpdir(), "starboard-134-new-project-dialog-mobile.png"), caret: "initial" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await dialog.getByLabel("Platforms", { exact: true }).fill("web, ios");
  await dialog.getByRole("button", { name: "Choose Empty Folder…", exact: true }).click();
  await expect(page).toHaveURL(/#\/gallery$/);
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("button", { name: /^created-project/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /0 errors, 0 warnings/ })).toBeVisible();
  const core = createNodeCore();
  try { expect(await destination(page)).toEqual(await core.init(["web", "ios"])); }
  finally { core.close(); }
  await healthy();
  await page.screenshot({ path: join(tmpdir(), "starboard-134-new-project-created.png"), caret: "initial" });
  await page.getByRole("button", { name: /^created-project/ }).click();
  const command = page.getByRole("menuitem", { name: "New Project…", exact: true });
  await command.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("button", { name: /^created-project/ })).toBeFocused();
  await healthy();
});

test("validates platforms before picking and preserves picker and dialog cancellation", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Editable browser folder creation is Chromium-only.");
  await picker(page);
  const healthy = health(page);
  await page.goto("./");
  const start = page.getByRole("button", { name: "New Project…", exact: true });
  await start.click();
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  await dialog.getByLabel("Platforms", { exact: true }).fill("Web");
  await dialog.getByRole("button", { name: "Choose Empty Folder…", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("lower-case");
  expect(await page.evaluate(() => (globalThis as unknown as { __projectPicker: { calls: number } }).__projectPicker.calls)).toBe(0);
  await dialog.getByLabel("Platforms", { exact: true }).fill("web");
  await page.evaluate(() => { (globalThis as unknown as { __projectPicker: { cancel: boolean } }).__projectPicker.cancel = true; });
  await dialog.getByRole("button", { name: "Choose Empty Folder…", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Choose Empty Folder…", exact: true })).toBeEnabled();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(start).toBeFocused();
  await healthy();
});

test("refuses a hidden occupied destination without modifying it or leaving the start screen", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Editable browser folder creation is Chromium-only.");
  await picker(page, true);
  const healthy = health(page);
  await page.goto("./");
  await page.getByRole("button", { name: "New Project…", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  await dialog.getByRole("button", { name: "Choose Empty Folder…", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("empty");
  expect(await destination(page)).toEqual({ ".keep": "keep" });
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Starboard", exact: true })).toBeVisible();
  await healthy();
});

test("a delayed actual initialization cannot write or replace a newer project", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Editable browser folder creation is Chromium-only.");
  await picker(page);
  await page.addInitScript(() => {
    const state = { held: false, release: (): void => undefined };
    (globalThis as unknown as { __projectInit: typeof state }).__projectInit = state;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function(message: unknown, options?: Transferable[] | StructuredSerializeOptions) {
      const call = message as { type?: string; fn?: string };
      if (call.type === "call" && call.fn === "init" && !state.held) {
        state.held = true;
        state.release = () => { Reflect.apply(post, this, options === undefined ? [message] : [message, options]); };
        return;
      }
      Reflect.apply(post, this, options === undefined ? [message] : [message, options]);
    };
  });
  const healthy = health(page);
  await page.goto("./");
  await page.getByRole("button", { name: "New Project…", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  await dialog.getByRole("button", { name: "Choose Empty Folder…", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (globalThis as unknown as { __projectInit: { held: boolean } }).__projectInit.held)).toBe(true);
  await page.evaluate(async (files) => {
    await (globalThis as unknown as { __starboardE2E: { open(files: Record<string, string>, name: string): Promise<void> } }).__starboardE2E.open(files, "newer-project");
  }, travelApp());
  await page.evaluate(() => (globalThis as unknown as { __projectInit: { release(): void } }).__projectInit.release());
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("button", { name: /^newer-project/ })).toBeVisible();
  expect(await destination(page)).toEqual({});
  await expect(page.getByRole("status").filter({ hasText: /Could not create/ })).toHaveCount(0);
  await healthy();
});

test("New Project stays disabled while the mounted flow editor holds a draft", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Creation requires File System Access; unavailable shells have separate coverage.");
  await picker(page);
  const healthy = health(page);
  await page.goto("./");
  await openFiles(page, travelApp(), "draft project");
  await page.evaluate(() => { location.hash = "#/flows/add-activity/edit"; });
  await page.getByRole("button", { name: "Source", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Markdown of add-activity.md" });
  await expect(editor).toBeVisible();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 100));
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("Keep this unsaved draft.");
  await page.locator(".project-menu > .toolbar__title").click();
  await expect(page.getByRole("menuitem", { name: /New Project/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+Shift+n");
  await expect(page.getByRole("dialog", { name: "New project", exact: true })).not.toBeVisible();
  await expect(editor).toContainText("Keep this unsaved draft.");
  await page.clock.resume();
  await healthy();
});
