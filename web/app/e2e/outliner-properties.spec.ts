// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { test, expect } from "./test.ts";
import { openFiles, hostFiles, expectNoAxeViolations, REGISTRY } from "./helpers.ts";

const fixture = {
  "starboard.yaml": `version: 1
platforms:
  macos: {formFactors: [desktop]}
  android: {formFactors: [phone]}
areas: [outline]
`,
  [REGISTRY]: `screens:
  outline.editor:
    title: Outline editor
    area: outline
    purpose: Edit a nested outline using native text input.
    presentation: root
    status: {macos: proposed, android: proposed}
    states: [empty, editing]
    layout:
      - region: rows
        kind: list
        item: {kind: field, label: Editable row}
`,
};

test("outliner shared metadata and phone overrides edit, reopen and restore inheritance", async ({ page }) => {
  await page.goto("./");
  await openFiles(page, fixture, "outliner");
  await page.evaluate(() => { location.hash = "#/screens/outline.editor"; });
  const screen = page.getByRole("form", { name: "Screen", exact: true });
  await screen.getByText("More screen properties", { exact: true }).click();
  await screen.getByLabel("States", { exact: true }).fill('["empty","editing","collapsed"]');
  await screen.getByRole("button", { name: "Apply States", exact: true }).click();
  await expect(screen.getByLabel("States", { exact: true })).toHaveValue('[\n  "empty",\n  "editing",\n  "collapsed"\n]');
  await screen.getByLabel("Platform note", { exact: true }).fill("Native input on both platforms");
  await screen.getByRole("button", { name: "Apply Platform note", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("Native input on both platforms");
  const before = await hostFiles(page);
  await screen.getByLabel("States", { exact: true }).fill('[1]');
  await screen.getByRole("button", { name: "Apply States", exact: true }).click();
  await expect(screen.getByRole("alert")).toContainText("wrong shape");
  expect((await hostFiles(page))[REGISTRY]).toBe(before[REGISTRY]);

  await page.getByRole("tab", { name: "phone", exact: true }).click();
  await page.getByRole("button", { name: /Override layout for phone/ }).click();
  await expect(page.getByRole("tab", { name: "phone · override", exact: true })).toBeVisible();
  await page.getByRole("treeitem", { name: /^rows / }).click();
  const region = page.getByRole("form", { name: "Region · rows", exact: true });
  await region.getByText("More region properties", { exact: true }).click();
  await region.getByLabel("Region platform note", { exact: true }).fill("Touch actions beside the row");
  await region.getByRole("button", { name: "Apply Region platform note", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("Touch actions beside the row");
  await page.getByRole("button", { name: "Use shared layout for phone", exact: true }).click();
  await expect(page.getByRole("tab", { name: "phone", exact: true })).toBeVisible();
  const saved = await hostFiles(page);
  expect(saved[REGISTRY]).not.toContain("Touch actions beside the row");
  expect(saved[REGISTRY]).toContain("Native input on both platforms");
  await openFiles(page, saved, "outliner reopened");
  await page.evaluate(() => { location.hash = "#/screens/outline.editor"; });
  await screen.getByText("More screen properties", { exact: true }).click();
  await expect(screen.getByLabel("Platform note", { exact: true })).toHaveValue("Native input on both platforms");
  await expect(screen.getByLabel("Status (shared value or platform map)", { exact: true })).toHaveValue(/android/);
  await expectNoAxeViolations(page);
});
