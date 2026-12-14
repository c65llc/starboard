// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { createHash } from "node:crypto";
import { expect, test } from "./test.ts";
import { widgetsProject } from "./fixtures/widgets.ts";
import { MOVES } from "./fixtures/canvas.ts";
import { coreFormat, expectNoAxeViolations, hostFiles, openFiles, pickScreen, putFile, REGISTRY } from "./helpers.ts";
const library = (page: import("@playwright/test").Page) => page.getByRole("complementary", { name: "Navigator" });

test("removing an unused definition confirms, preserves cancel and restores history", async ({ page }) => {
  await page.goto("./");
  const source = widgetsProject();
  await openFiles(page, { ...source, ...await coreFormat(page, source) });
  await pickScreen(page, MOVES);
  await library(page).getByRole("treeitem", { name: /^search-bar widget/ }).click();
  await library(page).getByRole("button", { name: "Edit search-bar definition", exact: true }).click();
  const before = await hostFiles(page);
  const remove = page.getByRole("button", { name: "Remove definition", exact: true });
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Remove search-bar?", exact: true });
  await expect(dialog).toBeVisible();
  await expectNoAxeViolations(page);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(remove).toBeFocused();
  expect(await hostFiles(page)).toEqual(before);
  await remove.click();
  await dialog.getByRole("button", { name: "Remove definition", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#/screens/${MOVES}$`));
  const saved = await hostFiles(page);
  expect(saved[REGISTRY]).not.toContain("search-bar:");
  for (const [path, text] of Object.entries(before)) if (path !== REGISTRY) expect(saved[path]).toBe(text);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before[REGISTRY]);
  await expect(page).toHaveURL(/#\/widgets\/search-bar$/);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(saved[REGISTRY]);
  await expect(page).toHaveURL(new RegExp(`#/screens/${MOVES}$`));
  await openFiles(page, saved);
  await expect(library(page).getByRole("treeitem", { name: /^search-bar widget/ })).toHaveCount(0);
  await expectNoAxeViolations(page);
});


test("removal refuses instances in platform overrides and other definitions with named owners", async ({ page }) => {
  for (const variant of [true, false]) {
    const files = widgetsProject();
    if (variant) files[REGISTRY] = (files[REGISTRY] ?? "").replace("  demo.empty:", "    layouts:\n      phone:\n        - {region: phone, widget: search-bar}\n  demo.empty:");
    else files[REGISTRY] += "  wrapper:\n    title: Wrapper\n    layout:\n      - region: list\n        kind: list\n        item: {region: search, widget: search-bar}\n";
    await page.goto("./");
    await openFiles(page, { ...files, ...await coreFormat(page, files) });
    await library(page).getByRole("treeitem", { name: /^search-bar widget/ }).click();
    await library(page).getByRole("button", { name: "Edit search-bar definition", exact: true }).click();
    const before = await hostFiles(page);
    await page.getByRole("button", { name: "Remove definition", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Remove search-bar?", exact: true });
    await expect(dialog.getByRole("alert")).toContainText(variant ? "phone" : "wrapper");
    await expect(dialog.getByRole("alert")).toContainText("Remove those instances");
    await expect(dialog.getByRole("button", { name: "Remove definition", exact: true })).toBeDisabled();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(await hostFiles(page)).toEqual(before);
  }
});

test("an inherited definition names its base and refuses removal without writing", async ({ page }) => {
  const files = widgetsProject();
  const source = "widgets:\n  inherited-bar:\n    title: Inherited bar\n    layout:\n      - {region: root, kind: bar}\n";
  const sha = (text: string) => createHash("sha256").update(text).digest("hex");
  const commit = "0123456789abcdef0123456789abcdef01234567";
  files["starboard.yaml"] += `extends:\n  name: shell\n  repo: ../shell\n  commit: ${commit}\n`;
  files[".starboard/base/shell/screens.yaml"] = source;
  files["starboard.lock.json"] = JSON.stringify({ version: 1, extends: { name: "shell", repo: "../shell", commit, digest: `sha256:${sha(`${sha(source)}  screens.yaml\n`)}` }, widgets: ["inherited-bar"] });
  await page.goto("./");
  await openFiles(page, files);
  await library(page).getByRole("treeitem", { name: /^inherited-bar widget/ }).click();
  await library(page).getByRole("button", { name: "Inspect inherited-bar definition", exact: true }).click();
  const before = await hostFiles(page);
  await page.getByRole("button", { name: "Remove definition", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Remove inherited-bar?", exact: true });
  await expect(dialog.getByRole("alert")).toContainText("inherited from shell");
  await expect(dialog.getByRole("button", { name: "Remove definition", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  expect(await hostFiles(page)).toEqual(before);
});

test("a concurrent source edit is reloaded before a confirmed removal can write", async ({ page }) => {
  await page.goto("./");
  const files = widgetsProject();
  await openFiles(page, { ...files, ...await coreFormat(page, files) });
  await library(page).getByRole("treeitem", { name: /^search-bar widget/ }).click();
  await library(page).getByRole("button", { name: "Edit search-bar definition", exact: true }).click();
  const before = await hostFiles(page);
  await page.getByRole("button", { name: "Remove definition", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Remove search-bar?", exact: true });
  const external = `${before[REGISTRY]}\n# Preserved from another editor.\n`;
  await putFile(page, REGISTRY, external);
  await dialog.getByRole("button", { name: "Remove definition", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /Reloaded: changed on disk/ })).toBeVisible();
  expect((await hostFiles(page))[REGISTRY]).toBe(external);
  await expect(dialog).not.toBeVisible();
  await expect(library(page).getByRole("treeitem", { name: /^search-bar widget/ })).toBeVisible();
});


test("definitions stay inspectable without a canvas and last-widget removal history returns to Screens", async ({ page }) => {
  await page.goto("./");
  const files = widgetsProject();
  files[REGISTRY] = "widgets:\n  last-note:\n    title: Last note\n    layout:\n      - {region: text, kind: text, label: Last note}\n";
  await openFiles(page, { ...files, ...await coreFormat(page, files) });
  await page.evaluate(() => { location.hash = "#/screens"; });
  await expect(page.getByText("No screens yet:", { exact: false })).toBeVisible();
  const item = library(page).getByRole("treeitem", { name: /^last-note widget/ });
  await expect(item).toBeEnabled();
  await expect(library(page).getByRole("treeitem", { name: "row", exact: true })).toBeDisabled();
  const before = await hostFiles(page);
  await item.click();
  await library(page).getByRole("button", { name: "Edit last-note definition", exact: true }).click();
  expect(await hostFiles(page)).toEqual(before);
  await page.getByRole("button", { name: "Remove definition", exact: true }).click();
  await page.getByRole("dialog", { name: "Remove last-note?", exact: true }).getByRole("button", { name: "Remove definition", exact: true }).click();
  await expect(page).toHaveURL(/#\/screens$/);
  const saved = await hostFiles(page);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page).toHaveURL(/#\/widgets\/last-note$/);
  expect(await hostFiles(page)).toEqual(before);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(page).toHaveURL(/#\/screens$/);
  expect(await hostFiles(page)).toEqual(saved);
});
