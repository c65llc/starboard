// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { createNodeCore } from "@c65llc/starboard-core/node";
import { expect, test } from "./test.ts";
import { widgetsProject } from "./fixtures/widgets.ts";
import { cspViolations, expectNoAxeViolations, hostFiles, openFiles, pickScreen, REGISTRY, toScreens } from "./helpers.ts";
import type { Files } from "./helpers.ts";

const NAME = "svg-export";
const SCREEN = "trip.timeline";
const LABEL = "Export Wireframe SVG…";
function health(page: Page): () => Promise<void> {
  const csp = cspViolations(page); const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  return async () => { await expectNoAxeViolations(page); expect(csp).toEqual([]); expect(errors).toEqual([]); await expect(page.locator("vite-error-overlay")).toHaveCount(0); };
}
async function command(page: Page, name = NAME, keyboard = false): Promise<Locator> {
  const opener = page.getByRole("button", { name: new RegExp(`^${name}`) });
  if (keyboard) { await opener.focus(); await page.keyboard.press("ArrowDown"); }
  else await opener.click();
  const item = page.getByRole("menuitem", { name: LABEL, exact: true });
  await expect(item).toBeVisible();
  if (keyboard) {
    // The open menu is visible before its effect moves focus to the first item.
    await expect(page.getByRole("menu", { name: `Project ${name}`, exact: true }).getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Home");
    const count = await page.getByRole("menu", { name: "Project " + name, exact: true }).getByRole("menuitem").count();
    for (let index = 0; index < count && !(await item.evaluate(element => element === document.activeElement)); index++) await page.keyboard.press("ArrowDown");
    await expect(item).toBeFocused();
  }
  return item;
}
async function downloaded(page: Page, item: Locator, filename: string, expected: string, keyboard = false): Promise<void> {
  const next = page.waitForEvent("download");
  if (keyboard) await page.keyboard.press("Enter"); else await item.click();
  const file = await next;
  expect(file.suggestedFilename()).toBe(filename);
  expect(await file.failure()).toBeNull();
  expect(readFileSync(await file.path())).toEqual(Buffer.from(expected, "utf8"));
  await test.info().attach(filename, { path: await file.path(), contentType: "image/svg+xml" });
}
async function canonical(files: Files, widget?: string, factor = "phone", dark = false): Promise<string> {
  const core = createNodeCore();
  try {
    const model = await core.model(files);
    const modes = Object.fromEntries((model.design?.axes ?? []).map(axis => [axis.name, dark && axis.name === "appearance" ? "dark" : axis.base]));
    const theme = model.design?.ok ? { modes } : undefined;
    return await (widget ? core.renderWidget(files, widget, theme) : core.render(files, SCREEN, factor, undefined, theme));
  } finally { core.close(); }
}

test("File export uses the shown form factor and dark theme, with keyboard access and unchanged sources", async ({ page, browserName }) => {
  const healthy = health(page); const files = widgetsProject();
  files["starboard.yaml"] = (files["starboard.yaml"] ?? "").replaceAll("formFactors: [phone]", "formFactors: [phone, tablet]");
  await page.goto("./"); await openFiles(page, files, NAME); await pickScreen(page, SCREEN);
  await page.getByRole("tab", { name: "tablet", exact: true }).click();
  await page.getByRole("group", { name: "Wireframe theme" }).getByLabel("appearance", { exact: true }).selectOption("dark");
  const before = await hostFiles(page); const expected = await canonical(before, undefined, "tablet", true);
  const item = await command(page, NAME, true);
  await expectNoAxeViolations(page);
  // WebKit's screenshot helper injects an animation-sync stylesheet even with caret preservation.
  if (browserName === "chromium") await page.screenshot({ path: test.info().outputPath("svg-export-menu.png"), fullPage: true, caret: "initial" });
  await downloaded(page, item, `${SCREEN}.tablet.svg`, expected, true);
  await expect(page.getByRole("status").filter({ hasText: `SVG download started: ${SCREEN}.tablet.svg.` })).toBeVisible();
  await expect(page.getByRole("tab", { name: "tablet", exact: true })).toHaveAttribute("aria-selected", "true");
  expect(await hostFiles(page)).toEqual(before);
  await page.getByRole("navigation", { name: "Project" }).getByRole("link", { name: "Gallery", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(`^${NAME}`) }).click();
  await expect(page.getByRole("menuitem", { name: LABEL, exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape"); await healthy();
});

test("exports complete local and inherited widget definitions without changing sources or undo", async ({ page }) => {
  const healthy = health(page); const files = widgetsProject();
  const source = "widgets:\n  inherited-bar:\n    title: Inherited bar\n    tokens: toolbar\n    layout:\n      - {region: root, kind: bar, style: {surface: toolbar-bar-surface}}\n";
  const sha = (value: string) => createHash("sha256").update(value).digest("hex");
  const commit = "0123456789abcdef0123456789abcdef01234567";
  files["starboard.yaml"] += `extends:\n  name: shell\n  repo: ../shell\n  commit: ${commit}\n`;
  files[".starboard/base/shell/screens.yaml"] = source;
  files["starboard.lock.json"] = JSON.stringify({ version: 1, extends: { name: "shell", repo: "../shell", commit, digest: `sha256:${sha(`${sha(source)}  screens.yaml\n`)}` }, widgets: ["inherited-bar"] });
  await page.goto("./"); await openFiles(page, files, NAME);
  const before = await hostFiles(page);
  for (const widget of ["toolbar", "inherited-bar"]) {
    const library = page.getByRole("complementary", { name: "Navigator" });
    await library.getByRole("treeitem", { name: new RegExp(`^${widget} widget`) }).click();
    await library.getByRole("button", { name: `${widget === "toolbar" ? "Edit" : "Inspect"} ${widget} definition`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`#/widgets/${widget}$`));
    const couldUndo = await page.getByRole("button", { name: "Undo", exact: true }).isEnabled();
    await downloaded(page, await command(page), `${widget}.widget.svg`, await canonical(before, widget));
    expect(await hostFiles(page)).toEqual(before);
    expect(await page.getByRole("button", { name: "Undo", exact: true }).isEnabled()).toBe(couldUndo);
  }
  await healthy();
});

test("a view-only folder exports pending widget edits while its disk files and pending changes stay intact", async ({ page }) => {
  const healthy = health(page); const root = mkdtempSync(join(tmpdir(), "starboard-svg-export-")); const folder = join(root, NAME);
  const core = createNodeCore();
  try {
    let files: Files = { "starboard.yaml": "version: 1\nplatforms:\n  android: {formFactors: [phone]}\nareas: [demo]\n", [REGISTRY]: "screens:\n  demo.home:\n    title: Home\n    area: demo\n    presentation: root\n    layout:\n      - {region: card, widget: toolbar}\nwidgets:\n  toolbar:\n    title: Toolbar\n    layout:\n      - {region: label, kind: text, label: Original}\n" };
    files = { ...files, ...await core.format(files) };
    for (const [path, text] of Object.entries(files)) { const at = join(folder, path); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, text); }
    await page.goto("./"); await page.locator('input[type="file"]').setInputFiles(folder);
    await expect(page.getByRole("banner")).toContainText("View only"); await toScreens(page);
    const library = page.getByRole("complementary", { name: "Navigator" });
    await library.getByRole("treeitem", { name: /^toolbar widget/ }).click();
    await library.getByRole("button", { name: "Edit toolbar definition", exact: true }).click();
    await page.getByRole("tree", { name: "Widget layout" }).getByRole("treeitem", { name: /^label text/ }).click();
    const label = page.getByRole("form", { name: "Region · label", exact: true }).getByLabel("Label", { exact: true });
    await label.fill("Pending export 雪"); await label.press("Enter");
    const pending = page.getByRole("button", { name: /Not saved to disk \(\d+\)/ }); await expect(pending).toBeVisible();
    const edit = await core.edit(files, [{ op: "set", widget: "toolbar", path: "layout[0]", key: "label", value: "Pending export 雪" }]);
    const expected = await core.renderWidget({ ...files, ...edit.files }, "toolbar");
    await downloaded(page, await command(page), "toolbar.widget.svg", expected);
    await expect(pending).toBeVisible();
    for (const [path, text] of Object.entries(files)) expect(readFileSync(join(folder, path), "utf8")).toBe(text);
    await healthy();
  } finally { core.close(); rmSync(root, { recursive: true, force: true }); }
});

test("a browser save refusal reports its original cause and next step without a project write", async ({ page }) => {
  const healthy = health(page); await page.goto("./"); await openFiles(page, widgetsProject(), NAME); await pickScreen(page, SCREEN);
  const before = await hostFiles(page); const downloads: string[] = []; page.on("download", file => downloads.push(file.suggestedFilename()));
  await page.evaluate(() => { URL.createObjectURL = () => { throw new Error("export allocation fixture refused"); }; });
  await (await command(page)).click();
  await expect(page.getByRole("status").filter({ hasText: /Could not save the wireframe SVG: export allocation fixture refused.*retry Export Wireframe SVG/ })).toBeVisible();
  expect(await hostFiles(page)).toEqual(before); expect(downloads).toEqual([]); await healthy();
});

test("an actual delayed render reply cannot download after navigating away and back", async ({ page }) => {
  await page.addInitScript(() => {
    const state = { held: false, completed: false, release: (): void => undefined };
    (globalThis as unknown as { __svgExportDelay: typeof state }).__svgExportDelay = state;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function(message: unknown, options?: Transferable[] | StructuredSerializeOptions) {
      const call = message as { type?: string; fn?: string; id?: number };
      if (call.type === "call" && call.fn === "render" && !state.held) {
        state.held = true;
        const answered = (event: MessageEvent<{ type?: string; id?: number }>) => { if (event.data.type === "reply" && event.data.id === call.id) { state.completed = true; this.removeEventListener("message", answered); } };
        this.addEventListener("message", answered);
        state.release = () => { Reflect.apply(post, this, options === undefined ? [message] : [message, options]); };
        return;
      }
      Reflect.apply(post, this, options === undefined ? [message] : [message, options]);
    };
  });
  const healthy = health(page); await page.goto("./"); await openFiles(page, widgetsProject(), NAME); await pickScreen(page, SCREEN);
  const before = await hostFiles(page); const downloads: string[] = []; page.on("download", file => downloads.push(file.suggestedFilename()));
  await (await command(page)).click();
  await expect.poll(() => page.evaluate(() => (globalThis as unknown as { __svgExportDelay: { held: boolean } }).__svgExportDelay.held)).toBe(true);
  await page.getByRole("navigation", { name: "Project" }).getByRole("link", { name: "Gallery", exact: true }).click();
  await toScreens(page); await pickScreen(page, SCREEN);
  await page.evaluate(() => (globalThis as unknown as { __svgExportDelay: { release(): void } }).__svgExportDelay.release());
  await expect.poll(() => page.evaluate(() => (globalThis as unknown as { __svgExportDelay: { completed: boolean } }).__svgExportDelay.completed)).toBe(true);
  await page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); });
  await command(page); await page.keyboard.press("Escape");
  expect(downloads).toEqual([]); expect(await hostFiles(page)).toEqual(before);
  await expect(page.getByRole("status").filter({ hasText: /SVG download started/ })).toHaveCount(0); await healthy();
});
