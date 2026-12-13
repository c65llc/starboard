// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Page } from "@playwright/test";
import { createNodeCore } from "@c65llc/starboard-core/node";
import { expect, test } from "./test.ts";
import { coreFormat, cspViolations, expectNoAxeViolations, hostFiles, openFiles, REGISTRY } from "./helpers.ts";

const fixture = {
  "starboard.yaml": "version: 1\nplatforms:\n  macos: {formFactors: [desktop]}\n  android: {formFactors: [phone, tablet]}\nareas: [plans]\n",
  [REGISTRY]: `screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - {region: choose, kind: action, label: Choose, to: plans.home, params: {count: 20, enabled: true, literal: "20"}}
      - {region: plain, kind: action, label: Plain}
`,
};

async function selectParameters(page: Page): Promise<void> {
  await page.evaluate(() => { location.hash = "#/screens/plans.home"; });
  await page.getByRole("treeitem", { name: /^choose / }).click();
  await expect(page.getByRole("group", { name: "Link parameters", exact: true })).toBeVisible();
}
const parameters = (page: Page) => page.getByRole("group", { name: "Link parameters", exact: true });
const value = (page: Page, name: string) => parameters(page).getByRole("group", { name: `Parameter ${name}`, exact: true }).getByRole("textbox", { name: / value$/ });

const savedSources = { count: '!!int "9007199254740993"', enabled: '!!bool "true"', literal: '!!str "20"' };

async function parameterSources(page: Page, widget = false): Promise<Record<string, string> | undefined> {
  const core = createNodeCore();
  try {
    const model = await core.model(await hostFiles(page));
    const layout = widget ? model.widgets.find(value => value.id === "linked-action")?.layout : model.screens.find(value => value.id === "plans.home")?.layout;
    return layout?.[0]?.paramsSource;
  } finally { core.close(); }
}


test("parameter drafts preview without writes, preserve scalar types through save/reopen and reset locally", async ({ page }) => {
  const csp = cspViolations(page);
  await page.goto("./");
  await openFiles(page, { ...fixture, ...await coreFormat(page, fixture) }, "typed parameters");
  await selectParameters(page);
  await expect(value(page, "count")).toHaveValue("20");
  await expect(value(page, "enabled")).toHaveValue("true");
  await expect(value(page, "literal")).toHaveValue('"20"');
  const before = await hostFiles(page);
  await value(page, "count").fill("9007199254740993");
  await parameters(page).getByRole("button", { name: "Preview parameters", exact: true }).click();
  await expect(parameters(page)).toContainText("Preview: opens plans.home");
  expect(await hostFiles(page)).toEqual(before);
  await parameters(page).getByRole("button", { name: "Save parameters", exact: true }).click();
  await expect.poll(() => parameterSources(page)).toEqual(savedSources);
  const saved = await hostFiles(page);
  expect(saved[REGISTRY]).not.toContain("paramsSource");
  await openFiles(page, saved, "parameters reopened");
  await selectParameters(page);
  await expect(value(page, "count")).toHaveValue("9007199254740993");
  await expect(value(page, "literal")).toHaveValue('"20"');
  await value(page, "count").fill("21");
  await parameters(page).getByRole("button", { name: "Reset parameters", exact: true }).click();
  await expect(value(page, "count")).toHaveValue("9007199254740993");
  expect(await hostFiles(page)).toEqual(saved);
  await parameters(page).getByRole("button", { name: "Add parameter", exact: true }).click();
  const added = parameters(page).getByRole("group", { name: /^New parameter/ });
  await expect(added.getByRole("textbox", { name: / name$/ })).toBeFocused();
  await added.getByRole("textbox", { name: / name$/ }).fill("filter");
  await value(page, "filter").fill('"active"');
  await parameters(page).getByRole("button", { name: "Preview parameters", exact: true }).click();
  await expect(parameters(page).getByRole("button", { name: "Save parameters", exact: true })).toBeEnabled();
  await parameters(page).getByRole("button", { name: "Save parameters", exact: true }).click();
  await expect.poll(() => parameterSources(page)).toEqual({ ...savedSources, filter: '!!str "active"' });
  const afterAdd = await hostFiles(page);
  await parameters(page).getByRole("group", { name: "Parameter filter", exact: true }).getByRole("button", { name: /^Remove parameter/ }).click();
  await parameters(page).getByRole("button", { name: "Reset parameters", exact: true }).click();
  await expect(value(page, "filter")).toHaveValue('"active"');
  expect(await hostFiles(page)).toEqual(afterAdd);
  const link = page.getByRole("form", { name: "Region · choose", exact: true }).getByRole("combobox", { name: /^Navigates to/ });
  await link.fill("");
  await link.press("Enter");
  await expect.poll(() => parameterSources(page)).toBeUndefined();
  await expect(parameters(page)).toContainText("Set Navigates to");
  await expect(parameters(page).getByRole("button", { name: "Add parameter", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => parameterSources(page)).toEqual({ ...savedSources, filter: '!!str "active"' });
  expect(await hostFiles(page)).toEqual(afterAdd);
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("invalid keys, nested/null values and orphaned parameters cannot write", async ({ page }) => {
  const csp = cspViolations(page);
  await page.goto("./");
  await openFiles(page, fixture, "parameter refusals");
  await selectParameters(page);
  const before = await hostFiles(page);
  await parameters(page).getByRole("group", { name: "Parameter count", exact: true }).getByRole("textbox", { name: / name$/ }).fill("Count");
  await parameters(page).getByRole("button", { name: "Preview parameters", exact: true }).click();
  await expect(parameters(page).getByRole("alert")).toContainText("lowercase");
  expect(await hostFiles(page)).toEqual(before);
  await parameters(page).getByRole("button", { name: "Reset parameters", exact: true }).click();
  for (const invalid of ["{nested: 1}", "null", "20, extra: true"]) {
    await value(page, "count").fill(invalid);
    await parameters(page).getByRole("button", { name: "Preview parameters", exact: true }).click();
    await expect(parameters(page).getByRole("alert")).toContainText("must be a single value");
    await expect(parameters(page).getByRole("button", { name: "Save parameters", exact: true })).toBeDisabled();
    expect(await hostFiles(page)).toEqual(before);
    await parameters(page).getByRole("button", { name: "Reset parameters", exact: true }).click();
  }
  await page.getByRole("treeitem", { name: /^plain / }).click();
  await expect(parameters(page)).toContainText("Set Navigates to");
  await expect(parameters(page).getByRole("button", { name: "Add parameter", exact: true })).toBeDisabled();
  expect(await hostFiles(page)).toEqual(before);
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("shared definition parameters preview without writes and preserve instance overrides after save and reopen", async ({ page }) => {
  const csp = cspViolations(page);
  const files = { ...fixture, [REGISTRY]: `${fixture[REGISTRY]}      - {region: shared, widget: linked-action}
      - {region: pinned, widget: linked-action, set: {choose: {params: {count: 7}}}}
widgets:
  linked-action:
    title: Linked action
    layout:
      - {region: choose, kind: action, label: Choose, to: plans.home, params: {count: 20, enabled: true, literal: "20"}}
` };
  const chooseDefinition = async () => {
    await page.evaluate(() => { location.hash = "#/widgets/linked-action"; });
    await page.getByRole("tree", { name: "Widget layout", exact: true }).getByRole("treeitem", { name: /^choose / }).click();
    await expect(parameters(page)).toBeVisible();
  };
  await page.goto("./");
  await openFiles(page, { ...files, ...await coreFormat(page, files) }, "shared parameter definitions");
  await chooseDefinition();
  const before = await hostFiles(page);
  await value(page, "count").fill("9007199254740993");
  await parameters(page).getByRole("button", { name: "Preview parameters", exact: true }).click();
  await expect(parameters(page)).toContainText("Preview: opens plans.home");
  expect(await hostFiles(page)).toEqual(before);
  await parameters(page).getByRole("button", { name: "Save parameters", exact: true }).click();
  await expect.poll(() => parameterSources(page, true)).toEqual(savedSources);
  const saved = await hostFiles(page);
  expect(saved[REGISTRY]?.split("widgets:\n")[0]).toBe(before[REGISTRY]?.split("widgets:\n")[0]);
  expect(saved[REGISTRY]).toContain("count: 7");
  expect(saved[REGISTRY]).not.toContain("paramsSource");
  await openFiles(page, saved, "shared parameters reopened");
  await chooseDefinition();
  await expect(value(page, "count")).toHaveValue("9007199254740993");
  await expect(value(page, "literal")).toHaveValue('"20"');
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});
