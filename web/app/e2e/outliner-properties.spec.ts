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

const motionFixture = {
  "starboard.yaml": `version: 1
platforms:
  macos: {formFactors: [desktop]}
  android: {formFactors: [phone, tablet]}
areas: [outline]
`,
  [REGISTRY]: `widgets:
  outline-row:
    title: Outline row
    layout:
      - region: row
        kind: action
        label: Shared row
        status: proposed
        width: 180
        on: [{trigger: hover, action: toggle}]
screens:
  outline.editor:
    title: Outline editor
    area: outline
    presentation: root
    states: [empty, editing]
    layout:
      - region: inherited-row
        widget: outline-row
        on: [{trigger: long-press, action: set-state, state: editing}]
      - {region: details, kind: action, label: Details, to: outline.detail}
  outline.detail:
    title: Detail
    area: outline
    presentation: push
    layout: [{region: title, kind: text, label: Detail}]
`,
};

test("screen form factors and motion fields survive variant copy, inheritance and reopening", async ({ page }) => {
  await page.goto("./");
  await openFiles(page, motionFixture, "outline motion");
  await page.evaluate(() => { location.hash = "#/screens/outline.editor"; });
  const screen = page.getByRole("form", { name: "Screen", exact: true });
  const more = async (form: ReturnType<typeof page.getByRole>, name: string) => {
    const summary = form.getByText(name, { exact: true });
    const open = await summary.evaluate(element => element.parentElement?.hasAttribute("open"));
    if (!open) await summary.click();
  };
  await more(screen, "More screen properties");
  await screen.getByLabel("Form factors", { exact: true }).fill('["desktop","phone","tablet"]');
  await screen.getByRole("button", { name: "Apply Form factors", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("formFactors: [desktop, phone, tablet]");

  await page.getByRole("treeitem", { name: /^details / }).click();
  const details = page.getByRole("form", { name: "Region · details", exact: true });
  await more(details, "More region properties");
  await details.getByLabel("Visible in states", { exact: true }).fill('["empty","editing"]');
  await details.getByRole("button", { name: "Apply Visible in states", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("in: [empty, editing]");
  await more(details, "More region properties");
  await details.getByLabel("Interactions", { exact: true }).fill('[{"trigger":"tap","action":"set-state","state":"editing"}]');
  await details.getByRole("button", { name: "Apply Interactions", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toMatch(/(?:"trigger"|trigger):\s*(?:"tap"|tap)(?=[,\s}])/);
  await more(details, "More region properties");
  await details.getByLabel("Transition token", { exact: true }).fill("@token:slide");
  await details.getByRole("button", { name: "Apply Transition token", exact: true }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("@token:slide");

  for (const factor of ["phone", "tablet"]) {
    await page.getByRole("tab", { name: factor, exact: true }).click();
    await page.getByRole("button", { name: `Override layout for ${factor}`, exact: true }).click();
    await expect(page.getByRole("tab", { name: `${factor} · override`, exact: true })).toBeVisible();
    await page.getByRole("treeitem", { name: /^details / }).click();
    await more(details, "More region properties");
    await expect(details.getByLabel("Interactions", { exact: true })).toHaveValue(/set-state/);
    await expect(details.getByLabel("Transition token", { exact: true })).toHaveValue("@token:slide");

    await page.getByRole("treeitem", { name: /^inherited-row / }).click();
    const instance = page.getByRole("form", { name: "Region · inherited-row", exact: true });
    await more(instance, "More region properties");
    await expect(instance.getByLabel("Width", { exact: true })).toHaveValue("");
    await expect(instance.getByText(/Inherited values.*width 180/)).toBeVisible();
    await expect(instance.getByLabel("Interactions", { exact: true })).toHaveValue(/long-press/);
    await expect(instance.getByLabel("Interactions", { exact: true })).not.toHaveValue(/hover/);
  }
  await page.getByRole("tab", { name: "phone · override", exact: true }).click();
  await page.getByRole("button", { name: "Use shared layout for phone", exact: true }).click();
  await expect(page.getByRole("tab", { name: "phone", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "tablet · override", exact: true })).toBeVisible();
  const saved = await hostFiles(page);
  const registry = saved[REGISTRY] ?? "";
  expect(registry.match(/(?:"trigger"|trigger):\s*(?:"hover"|hover)(?=[,\s}])/g)).toHaveLength(1);
  expect(registry.match(/(?:"trigger"|trigger):\s*(?:"long-press"|long-press)(?=[,\s}])/g)).toHaveLength(2);
  expect(registry.match(/width: 180/g)).toHaveLength(1);

  await openFiles(page, saved, "outline motion reopened");
  await page.evaluate(() => { location.hash = "#/screens/outline.editor"; });
  await more(screen, "More screen properties");
  await expect(screen.getByLabel("Form factors", { exact: true })).toHaveValue(/desktop[\s\S]*phone[\s\S]*tablet/);
  await expect(page.getByRole("tab", { name: "phone", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "tablet · override", exact: true }).click();
  await page.getByRole("treeitem", { name: /^details / }).click();
  await more(details, "More region properties");
  await expect(details.getByLabel("Transition token", { exact: true })).toHaveValue("@token:slide");
  await expectNoAxeViolations(page);
});
