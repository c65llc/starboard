// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { createHash } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./test.ts";
import { widgetsProject } from "./fixtures/widgets.ts";
import { MOVES } from "./fixtures/canvas.ts";
import { coreFormat, cspViolations, expectNoAxeViolations, hostFiles, openFiles, pickScreen, putFile, REGISTRY } from "./helpers.ts";

const library = (page: Page) => page.getByRole("complementary", { name: "Navigator" });
const tree = (page: Page) => page.getByRole("tree", { name: "Widget layout" });
const widgetForm = (page: Page) => page.getByRole("form", { name: "Widget", exact: true });
const rowForm = (page: Page, name: string) => page.getByRole("form", { name: `Region · ${name}`, exact: true });
const image = (page: Page, id: string) => page.getByRole("img", { name: `Wireframe of widget ${id}`, exact: true });

async function definition(page: Page, id: string): Promise<void> {
  await library(page).getByRole("treeitem", { name: new RegExp(`^${id} widget`) }).click();
  await library(page).getByRole("button", { name: `Edit ${id} definition`, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#/widgets/${id}$`));
  await expect(image(page, id)).toBeVisible();
}

async function field(page: Page, label: string, value: string): Promise<void> {
  const input = widgetForm(page).getByLabel(label, { exact: true });
  await input.fill(value);
  await input.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Saved · formatted" })).toBeVisible();
}

test("widget definition metadata and structured regions save and reopen without changing unrelated source", async ({ page }) => {
  const csp = cspViolations(page);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("./");
  const files = widgetsProject();
  const before = { ...files, ...await coreFormat(page, files) };
  await openFiles(page, before);
  await definition(page, "price-card");
  await expect(page.getByRole("tablist", { name: "View" }).getByRole("tab")).toHaveText(["Definition"]);
  await field(page, "Title", "Plan card");
  await field(page, "Purpose", "Choose a plan · 日本語");
  await field(page, "Token widget", "price-card");
  await tree(page).getByRole("treeitem", { name: /^card section/ }).click();
  const root = rowForm(page, "card");
  for (const label of ["Padding", "Gap"]) {
    await root.getByLabel(label, { exact: true }).fill("0");
    await root.getByLabel(label, { exact: true }).press("Enter");
    await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain(`${label.toLowerCase()}: 0`);
  }
  await expect(page.getByRole("button", { name: "Remove card", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Add region", exact: true }).click();
  await rowForm(page, "text").getByLabel("Name", { exact: true }).fill("notes");
  await rowForm(page, "text").getByLabel("Name", { exact: true }).press("Enter");
  await rowForm(page, "notes").getByLabel("Label", { exact: true }).fill("Plan details");
  await rowForm(page, "notes").getByLabel("Label", { exact: true }).press("Enter");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("Plan details");
  const saved = await hostFiles(page);
  expect(saved[REGISTRY]?.split("widgets:\n")[0]).toBe(before[REGISTRY]?.split("widgets:\n")[0]);
  expect(saved[REGISTRY]?.slice(saved[REGISTRY].indexOf("  search-bar:"))).toBe(before[REGISTRY]?.slice(before[REGISTRY].indexOf("  search-bar:")));
  for (const path of Object.keys(before).filter(p => p !== REGISTRY)) expect(saved[path]).toBe(before[path]);
  await openFiles(page, saved);
  await definition(page, "price-card");
  await expect(widgetForm(page).getByLabel("Title", { exact: true })).toHaveValue("Plan card");
  await expect(widgetForm(page).getByLabel("Purpose", { exact: true })).toHaveValue("Choose a plan · 日本語");
  await expect(widgetForm(page).getByLabel("Token widget", { exact: true })).toHaveValue("price-card");
  await expect(tree(page).getByRole("treeitem", { name: /^notes text/ })).toBeVisible();
  await expectNoAxeViolations(page);
  expect(errors).toEqual([]);
  expect(csp).toEqual([]);
});

test("shared widget labels reach screen instances while explicit instance overrides survive, with cross-route undo and redo", async ({ page }) => {
  const files = widgetsProject();
  files[REGISTRY] = (files[REGISTRY] ?? "").replace("      - {region: intro, kind: text, label: Intro}", "      - {region: shared, widget: toolbar}\n      - {region: pinned, widget: toolbar, set: {title: {label: Pinned}}}");
  await page.goto("./");
  await openFiles(page, files);
  await pickScreen(page, MOVES);
  await definition(page, "toolbar");
  await tree(page).getByRole("treeitem", { name: /^title header/ }).click();
  await rowForm(page, "title").getByLabel("Label", { exact: true }).fill("Shared");
  await rowForm(page, "title").getByLabel("Label", { exact: true }).press("Enter");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("Shared");
  const edited = await hostFiles(page);
  await page.getByRole("button", { name: "Back to screens", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#/screens/${MOVES}$`));
  const svg = page.locator("img.canvas__image");
  await expect.poll(async () => decodeURIComponent((await svg.getAttribute("src")) ?? "")).toContain(">Shared<");
  await expect.poll(async () => decodeURIComponent((await svg.getAttribute("src")) ?? "")).toContain(">Pinned<");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page).toHaveURL(/#\/widgets\/toolbar$/);
  await expect(rowForm(page, "title").getByLabel("Label", { exact: true })).toHaveValue("Title");
  await page.getByRole("button", { name: "Back to screens", exact: true }).click();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(page).toHaveURL(/#\/widgets\/toolbar$/);
  await expect(rowForm(page, "title").getByLabel("Label", { exact: true })).toHaveValue("Shared");
  expect((await hostFiles(page))[REGISTRY]).toBe(edited[REGISTRY]);
});

test("the definition library refuses a cyclic insertion without saving", async ({ page }) => {
  await page.goto("./");
  await openFiles(page, widgetsProject());
  await definition(page, "toolbar");
  await tree(page).getByRole("treeitem", { name: /^bar bar/ }).click();
  const before = await hostFiles(page);
  await library(page).getByRole("treeitem", { name: /^toolbar widget/ }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /Not saved:.*(contains|inside|cycle)/ })).toBeVisible();
  expect(await hostFiles(page)).toEqual(before);
  await expect(image(page, "toolbar")).toBeVisible();
});

test("a definition edit reloads an external change rather than overwriting it", async ({ page }) => {
  await page.goto("./");
  await openFiles(page, widgetsProject());
  await definition(page, "price-card");
  const before = await hostFiles(page);
  const external = `${before[REGISTRY]}\n# Kept from another editor.\n`;
  await putFile(page, REGISTRY, external);
  const purpose = widgetForm(page).getByLabel("Purpose", { exact: true });
  await purpose.fill("My stale change");
  await purpose.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /Reloaded: changed on disk/ })).toBeVisible();
  expect((await hostFiles(page))[REGISTRY]).toBe(external);
});


test("a widget lint finding opens its definition and an existing broken reference can be repaired after reordering", async ({ page }) => {
  const files = widgetsProject();
  files[REGISTRY] += "  broken-toolbar:\n    title: Broken toolbar\n    layout:\n      - region: root\n        kind: column\n        children:\n          - {region: first, kind: text, label: First}\n          - {region: missing, widget: not-defined}\n";
  await page.goto("./");
  await openFiles(page, files);
  await page.getByRole("region", { name: "Problems" }).getByRole("button", { name: /^error widget-unknown/ }).click();
  await expect(page).toHaveURL(/#\/widgets\/broken-toolbar$/);
  await expect(image(page, "broken-toolbar")).toBeVisible();
  await tree(page).getByRole("treeitem", { name: /^first text/ }).click();
  await page.getByRole("button", { name: "Remove first", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toContain("region: first");
  await tree(page).getByRole("treeitem", { name: /^missing(?: |$)/ }).click();
  await rowForm(page, "missing").getByRole("combobox", { name: "Widget", exact: true }).selectOption("search-bar");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("widget: search-bar");
  await expect(page.getByRole("button", { name: /^error widget-unknown/ })).toHaveCount(0);
  await rowForm(page, "missing").getByText("Labels in this instance", { exact: true }).click();
  await rowForm(page, "missing").getByText("Edit region as code", { exact: true }).click();
  await expect(rowForm(page, "missing").getByLabel("Changes to the widget as code", { exact: true })).toBeVisible();
  await expect(rowForm(page, "missing").getByLabel("Child regions as code", { exact: true })).toHaveCount(0);
  await expect(rowForm(page, "missing").getByLabel("Style as code", { exact: true })).toHaveCount(0);
});


test("widget theme previews switch environments without changing shared definitions", async ({ page }) => {
  await page.goto("./");
  await openFiles(page, widgetsProject());
  await definition(page, "toolbar");
  const before = await hostFiles(page);
  const original = await image(page, "toolbar").getAttribute("src");
  const theme = page.getByRole("group", { name: "Wireframe theme" });
  await theme.getByLabel("appearance", { exact: true }).selectOption("dark");
  await expect.poll(() => image(page, "toolbar").getAttribute("src")).not.toBe(original);
  const dark = await image(page, "toolbar").getAttribute("src");
  expect(decodeURIComponent(dark ?? "")).toContain('fill="#121212"');
  await theme.getByLabel("density", { exact: true }).selectOption("compact");
  await theme.getByRole("checkbox", { name: "Neutral" }).check();
  await expect.poll(() => image(page, "toolbar").getAttribute("src")).not.toBe(dark);
  await theme.getByRole("checkbox", { name: "Neutral" }).uncheck();
  await theme.getByLabel("appearance", { exact: true }).selectOption("light");
  await theme.getByLabel("density", { exact: true }).selectOption("standard");
  await expect.poll(() => image(page, "toolbar").getAttribute("src")).toBe(original);
  expect(await hostFiles(page)).toEqual(before);
});

test("inherited widget definitions are inspectable with a themed preview and disabled native fields", async ({ page }) => {
  const files = widgetsProject();
  const source = "widgets:\n  inherited-bar:\n    title: Inherited bar\n    tokens: toolbar\n    layout:\n      - {region: root, kind: bar, style: {surface: toolbar-bar-surface}}\n";
  const sha = (value: string) => createHash("sha256").update(value).digest("hex");
  const commit = "0123456789abcdef0123456789abcdef01234567";
  files["starboard.yaml"] += `extends:\n  name: shell\n  repo: ../shell\n  commit: ${commit}\n`;
  files[".starboard/base/shell/screens.yaml"] = source;
  files["starboard.lock.json"] = JSON.stringify({ version: 1, extends: { name: "shell", repo: "../shell", commit, digest: `sha256:${sha(`${sha(source)}  screens.yaml\n`)}` }, widgets: ["inherited-bar"] });
  await page.goto("./");
  await openFiles(page, files);
  await library(page).getByRole("treeitem", { name: /^inherited-bar widget/ }).click();
  await library(page).getByRole("button", { name: "Inspect inherited-bar definition", exact: true }).click();
  const preview = page.getByRole("img", { name: "Wireframe of inherited widget inherited-bar", exact: true });
  await expect(preview).toBeVisible();
  await expect(widgetForm(page).getByLabel("Title", { exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Add region", exact: true })).toBeDisabled();
  await tree(page).getByRole("treeitem", { name: /^root bar/ }).click();
  await expect(rowForm(page, "root").getByLabel("Name", { exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Remove root", exact: true })).toBeDisabled();
  const before = await hostFiles(page);
  const original = await preview.getAttribute("src");
  await page.getByRole("group", { name: "Wireframe theme" }).getByLabel("appearance", { exact: true }).selectOption("dark");
  await expect.poll(() => preview.getAttribute("src")).not.toBe(original);
  expect(await hostFiles(page)).toEqual(before);
  await expectNoAxeViolations(page);
});


test("a shared definition edit preserves a phone layout's explicit instance overrides", async ({ page }) => {
  const files = widgetsProject();
  files[REGISTRY] = (files[REGISTRY] ?? "").replace("  demo.empty:", "    layouts:\n      phone:\n        - {region: base, widget: toolbar}\n        - {region: phone, widget: toolbar, set: {title: {label: Phone}}}\n  demo.empty:");
  await page.goto("./");
  await openFiles(page, { ...files, ...await coreFormat(page, files) });
  await pickScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY]?.split("widgets:\n")[0];
  await definition(page, "toolbar");
  await tree(page).getByRole("treeitem", { name: /^title header/ }).click();
  const label = rowForm(page, "title").getByLabel("Label", { exact: true });
  await label.fill("Shared");
  await label.press("Enter");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("Shared");
  await page.getByRole("button", { name: "Back to screens", exact: true }).click();
  await page.getByRole("tab", { name: /^phone/ }).click();
  const svg = page.locator("img.canvas__image");
  await expect.poll(async () => decodeURIComponent((await svg.getAttribute("src")) ?? "")).toContain(">Shared<");
  await expect.poll(async () => decodeURIComponent((await svg.getAttribute("src")) ?? "")).toContain(">Phone<");
  expect((await hostFiles(page))[REGISTRY]?.split("widgets:\n")[0]).toBe(before);
});


test("list template names can be authored and reset without clearing required region names", async ({ page }) => {
  const files = widgetsProject();
  files[REGISTRY] += "  list-template:\n    title: List template\n    layout:\n      - region: rows\n        kind: list\n        item: {kind: text, label: Row}\n";
  await page.goto("./");
  await openFiles(page, files);
  await definition(page, "list-template");
  await tree(page).getByRole("treeitem", { name: /^rows list/ }).click();
  await expect(rowForm(page, "rows").getByLabel("Name", { exact: true })).toHaveAttribute("required", "");
  await tree(page).getByRole("treeitem", { name: /^item text/ }).click();
  let name = rowForm(page, "item").getByLabel("Name", { exact: true });
  await expect(name).not.toHaveAttribute("required", "");
  await name.fill("template");
  await name.press("Enter");
  name = rowForm(page, "template").getByLabel("Name", { exact: true });
  await expect(name).toHaveValue("template");
  await name.fill("");
  await name.press("Enter");
  await expect(rowForm(page, "item").getByLabel("Name", { exact: true })).toHaveValue("");
  const saved = await hostFiles(page);
  await openFiles(page, saved);
  await definition(page, "list-template");
  await tree(page).getByRole("treeitem", { name: /^item text/ }).click();
  await expect(rowForm(page, "item").getByLabel("Name", { exact: true })).toHaveValue("");
});

test("a malformed definition entry cannot redirect a selected region edit to its neighbor", async ({ page }) => {
  const files = widgetsProject();
  files[REGISTRY] += "  partial-layout:\n    title: Partial layout\n    layout:\n      - region: root\n        kind: column\n        children:\n          - invalid\n          - {region: first, kind: text, label: First}\n          - {region: second, kind: text, label: Second}\n";
  await page.goto("./");
  await openFiles(page, { ...files, ...await coreFormat(page, files) });
  await definition(page, "partial-layout");
  await tree(page).getByRole("treeitem", { name: /^second text/ }).click();
  await rowForm(page, "second").getByLabel("Label", { exact: true }).fill("Updated");
  await rowForm(page, "second").getByLabel("Label", { exact: true }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Saved · formatted" })).toBeVisible();
  const saved = await hostFiles(page);
  expect(saved[REGISTRY]).toContain("- invalid");
  expect(saved[REGISTRY]).toContain("region: first, kind: text, label: First");
  expect(saved[REGISTRY]).toContain("region: second, kind: text, label: Updated");
  await openFiles(page, saved);
  await definition(page, "partial-layout");
  await tree(page).getByRole("treeitem", { name: /^first text/ }).click();
  await expect(rowForm(page, "first").getByLabel("Label", { exact: true })).toHaveValue("First");
  await tree(page).getByRole("treeitem", { name: /^second text/ }).click();
  await expect(rowForm(page, "second").getByLabel("Label", { exact: true })).toHaveValue("Updated");
  await tree(page).getByRole("treeitem", { name: /^item(?: |$)/ }).click();
  await page.getByRole("button", { name: "Remove item", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toContain("- invalid");
  await expect(tree(page).getByRole("treeitem")).toHaveCount(3);
});

test("a multi-root definition can remove its first root while protecting the remaining root", async ({ page }) => {
  const csp = cspViolations(page);
  const files = widgetsProject();
  files[REGISTRY] += "  two-roots:\n    title: Two roots\n    layout:\n      - {region: first, kind: text, label: First}\n      - {region: remaining, kind: text, label: Remaining, status: invalid}\n";
  await page.goto("./");
  await openFiles(page, { ...files, ...await coreFormat(page, files) });
  await definition(page, "two-roots");
  await tree(page).getByRole("treeitem", { name: /^first text/ }).click();
  await expect(page.getByRole("button", { name: "Remove first", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Remove first", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toContain("region: first");
  await expect(tree(page).getByRole("treeitem")).toHaveCount(1);
  await tree(page).getByRole("treeitem", { name: /^remaining text/ }).click();
  await expect(page.getByRole("button", { name: "Remove remaining", exact: true })).toBeDisabled();
  const saved = await hostFiles(page);
  expect(saved[REGISTRY]).toContain("status: invalid");
  await openFiles(page, saved);
  await definition(page, "two-roots");
  await tree(page).getByRole("treeitem", { name: /^remaining text/ }).click();
  await expect(page.getByRole("button", { name: "Remove remaining", exact: true })).toBeDisabled();
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});
