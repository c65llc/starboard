// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { createHash } from "node:crypto";
import { expect, test } from "./test.ts";
import { widgetsProject } from "./fixtures/widgets.ts";
import { MOVES } from "./fixtures/canvas.ts";
import { coreFormat, cspViolations, expectNoAxeViolations, hostFiles, openFiles, pickScreen, REGISTRY } from "./helpers.ts";

const library = (page: import("@playwright/test").Page) => page.getByRole("complementary", { name: "Navigator" });

test("new widgets preview without writing, save and reopen through the definition editor", async ({ page }) => {
  const csp = cspViolations(page);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("./");
  const source = widgetsProject();
  const before = { ...source, ...await coreFormat(page, source) };
  await openFiles(page, before);
  await pickScreen(page, MOVES);
  await library(page).getByRole("button", { name: "New widget", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New widget", exact: true });
  await expect(dialog.getByLabel("Title", { exact: true })).toBeFocused();
  await dialog.getByLabel("ID", { exact: true }).fill("note-row");
  await dialog.getByLabel("Title", { exact: true }).fill("Note · 漢字");
  await dialog.getByLabel("Purpose", { exact: true }).fill("Reusable note for the outline");
  await dialog.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(dialog.getByRole("img", { name: "Preview of widget note-row", exact: true })).toBeVisible();
  expect(await hostFiles(page)).toEqual(before);
  await expectNoAxeViolations(page);
  await dialog.getByRole("button", { name: "Create widget", exact: true }).click();
  await expect(page).toHaveURL(/#\/widgets\/note-row$/);
  await expect(page.getByRole("img", { name: "Wireframe of widget note-row", exact: true })).toBeVisible();
  const saved = await hostFiles(page);
  expect(saved[REGISTRY]).toContain("Reusable note for the outline");
  expect(saved[REGISTRY]?.split("widgets:\n")[0]).toBe(before[REGISTRY]?.split("widgets:\n")[0]);
  for (const [path, text] of Object.entries(before)) if (path !== REGISTRY) expect(saved[path]).toBe(text);
  for (const id of ["price-card", "search-bar", "toolbar"]) await expect(library(page).getByRole("treeitem", { name: new RegExp(`^${id} widget`) })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before[REGISTRY]);
  await expect(page).toHaveURL(new RegExp(`#/screens/${MOVES}$`));
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(saved[REGISTRY]);
  await expect(page).toHaveURL(/#\/widgets\/note-row$/);
  await openFiles(page, saved);
  await library(page).getByRole("treeitem", { name: /^note-row widget/ }).click();
  await library(page).getByRole("button", { name: "Edit note-row definition", exact: true }).click();
  await expect(page.getByRole("form", { name: "Widget", exact: true }).getByLabel("Title", { exact: true })).toHaveValue("Note · 漢字");
  await expectNoAxeViolations(page);
  expect(errors).toEqual([]);
  expect(csp).toEqual([]);
});

test("widget creation rejects invalid and duplicate IDs, preserves the draft, and Escape cancels without writing", async ({ page }) => {
  await page.goto("./");
  await openFiles(page, widgetsProject());
  await pickScreen(page, MOVES);
  const before = await hostFiles(page);
  const opener = library(page).getByRole("button", { name: "New widget", exact: true });
  await opener.click();
  const dialog = page.getByRole("dialog", { name: "New widget", exact: true });
  await dialog.getByLabel("ID", { exact: true }).fill("Bad ID");
  await dialog.getByLabel("Title", { exact: true }).fill("My draft");
  await dialog.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText(/widget ID/i);
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue("My draft");
  expect(await hostFiles(page)).toEqual(before);
  await dialog.getByLabel("ID", { exact: true }).fill("toolbar");
  await dialog.getByRole("button", { name: "Create widget", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText(/already exists/i);
  expect(await hostFiles(page)).toEqual(before);
  await dialog.getByLabel("ID", { exact: true }).fill("valid-row");
  await dialog.getByLabel("Title", { exact: true }).fill("");
  await dialog.getByRole("button", { name: "Create widget", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText(/title/i);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
  expect(await hostFiles(page)).toEqual(before);
});


test("an empty widget library creates its first definition, places an instance and shows shared text edits", async ({ page }) => {
  const files = widgetsProject();
  files[REGISTRY] = (files[REGISTRY] ?? "").split("widgets:\n")[0] ?? "";
  await page.goto("./");
  await openFiles(page, files);
  await pickScreen(page, MOVES);
  await library(page).getByRole("button", { name: "New widget", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New widget", exact: true });
  await dialog.getByLabel("ID", { exact: true }).fill("note-row");
  await dialog.getByLabel("Title", { exact: true }).fill("Note");
  await dialog.getByRole("button", { name: "Create widget", exact: true }).click();
  await expect(page).toHaveURL(/#\/widgets\/note-row$/);
  await page.getByRole("button", { name: "Back to screens", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#/screens/${MOVES}$`));
  const item = library(page).getByRole("treeitem", { name: /^note-row widget/ });
  await item.click();
  await item.press("Enter");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("widget: note-row");
  await library(page).getByRole("button", { name: "Edit note-row definition", exact: true }).click();
  await page.getByRole("tree", { name: "Widget layout", exact: true }).getByRole("treeitem", { name: /^text text/ }).click();
  const text = page.getByRole("form", { name: "Region · text", exact: true }).getByLabel("Label", { exact: true });
  await text.fill("Shared note");
  await text.press("Enter");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("Shared note");
  await page.getByRole("button", { name: "Back to screens", exact: true }).click();
  await expect.poll(async () => decodeURIComponent(await page.locator("img.canvas__image").getAttribute("src") ?? "")).toContain(">Shared note<");
  await expectNoAxeViolations(page);
});

test("creation from an inherited definition refuses shadowing and preserves the imported base", async ({ page }) => {
  const files = widgetsProject();
  const source = "widgets:\n  inherited-bar:\n    title: Inherited bar\n    layout:\n      - {region: root, kind: bar}\n";
  const sha = (text: string) => createHash("sha256").update(text).digest("hex");
  const commit = "0123456789abcdef0123456789abcdef01234567";
  files["starboard.yaml"] += `extends:\n  name: shell\n  repo: ../shell\n  commit: ${commit}\n`;
  files[".starboard/base/shell/screens.yaml"] = source;
  files["starboard.lock.json"] = JSON.stringify({ version: 1, extends: { name: "shell", repo: "../shell", commit, digest: `sha256:${sha(`${sha(source)}  screens.yaml\n`)}` }, widgets: ["inherited-bar"] });
  await page.goto("./");
  await openFiles(page, { ...files, ...await coreFormat(page, files) });
  await library(page).getByRole("treeitem", { name: /^inherited-bar widget/ }).click();
  await library(page).getByRole("button", { name: "Inspect inherited-bar definition", exact: true }).click();
  const before = await hostFiles(page);
  await library(page).getByRole("button", { name: "New widget", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New widget", exact: true });
  await dialog.getByLabel("ID", { exact: true }).fill("inherited-bar");
  await dialog.getByLabel("Title", { exact: true }).fill("Local shadow");
  await dialog.getByRole("button", { name: "Create widget", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText(/base.*shell.*already defines/i);
  expect(await hostFiles(page)).toEqual(before);
  await dialog.getByLabel("ID", { exact: true }).fill("own-row");
  await dialog.getByRole("button", { name: "Create widget", exact: true }).click();
  await expect(page).toHaveURL(/#\/widgets\/own-row$/);
  const saved = await hostFiles(page);
  for (const [path, text] of Object.entries(before)) if (path !== REGISTRY) expect(saved[path]).toBe(text);
  expect(saved[REGISTRY]?.split("widgets:\n")[0]).toBe(before[REGISTRY]?.split("widgets:\n")[0]);
  await expectNoAxeViolations(page);
});


test("undo first-widget creation returns to an empty Screens view even after a widget selection", async ({ page }) => {
  for (const existing of [false, true]) {
    await page.goto("./");
    const files = widgetsProject();
    const registry = files[REGISTRY] ?? "";
    files[REGISTRY] = existing ? registry.slice(registry.indexOf("widgets:\n")) : "widgets: {}\n";
    await openFiles(page, { ...files, ...await coreFormat(page, files) });
    await page.evaluate(() => { location.hash = "#/screens"; });
    if (existing) {
      await page.evaluate(() => { location.hash = "#/widgets/search-bar"; });
      await page.getByRole("tree", { name: "Widget layout", exact: true }).getByRole("treeitem", { name: /^query field/ }).click();
      await page.getByRole("button", { name: "Back to screens", exact: true }).click();
    }
    const before = await hostFiles(page);
    await library(page).getByRole("button", { name: "New widget", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "New widget", exact: true });
    await dialog.getByLabel("ID", { exact: true }).fill("first-widget");
    await dialog.getByLabel("Title", { exact: true }).fill("First widget");
    await dialog.getByRole("button", { name: "Create widget", exact: true }).click();
    await expect(page).toHaveURL(/#\/widgets\/first-widget$/);
    const saved = await hostFiles(page);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page).toHaveURL(/#\/screens$/);
    await expect(page.getByText("No screens yet:", { exact: false })).toBeVisible();
    expect(await hostFiles(page)).toEqual(before);
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await expect(page).toHaveURL(/#\/widgets\/first-widget$/);
    expect(await hostFiles(page)).toEqual(saved);
  }
});
