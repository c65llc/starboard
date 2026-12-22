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
  await screen.locator("summary", { hasText: "States" }).click();
  await screen.getByLabel("Add state", { exact: true }).fill("collapsed");
  await screen.getByLabel("Add state", { exact: true }).press("Enter");
  await expect(screen.getByLabel("State 3", { exact: true })).toHaveValue("collapsed");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("states: [empty, editing, collapsed]");
  await screen.getByText("Where it appears", { exact: true }).click();
  await screen.getByLabel("Platform note", { exact: true }).fill("Native input on both platforms");
  await screen.getByLabel("Platform note", { exact: true }).blur();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("Native input on both platforms");
  const before = await hostFiles(page);
  // As code, text that is not a list of names stays with the reason, and is not written.
  await screen.getByText("Edit screen as code", { exact: true }).click();
  await screen.getByLabel("States as code", { exact: true }).fill("[1]");
  await screen.getByLabel("States as code", { exact: true }).blur();
  await expect(screen.getByRole("alert")).toContainText("Write a list of names");
  await screen.getByRole("button", { name: "Discard change to States as code", exact: true }).click();
  expect((await hostFiles(page))[REGISTRY]).toBe(before[REGISTRY]);

  await page.getByRole("tab", { name: "phone", exact: true }).click();
  await page.getByRole("button", { name: /Override layout for phone/ }).click();
  await expect(page.getByRole("tab", { name: "phone · override", exact: true })).toBeVisible();
  await page.getByRole("treeitem", { name: /^rows / }).click();
  const region = page.getByRole("form", { name: "Region · rows", exact: true });
  await region.getByText("Size and style", { exact: true }).click();
  await region.getByLabel("Region platform note", { exact: true }).fill("Touch actions beside the row");
  await region.getByLabel("Region platform note", { exact: true }).blur();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("Touch actions beside the row");
  await page.getByRole("button", { name: "Use shared layout for phone", exact: true }).click();
  await expect(page.getByRole("tab", { name: "phone", exact: true })).toBeVisible();
  const saved = await hostFiles(page);
  expect(saved[REGISTRY]).not.toContain("Touch actions beside the row");
  expect(saved[REGISTRY]).toContain("Native input on both platforms");
  await openFiles(page, saved, "outliner reopened");
  await page.evaluate(() => { location.hash = "#/screens/outline.editor"; });
  // The fold opened before stays open.
  await expect(screen.getByLabel("Platform note", { exact: true })).toHaveValue("Native input on both platforms");
  await expect(screen.getByRole("combobox", { name: /android/ })).toHaveValue("proposed");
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
    const summary = form.locator("summary", { hasText: new RegExp(`^${name}$`) });
    const open = await summary.evaluate(element => element.parentElement?.hasAttribute("open"));
    if (!open) await summary.click();
  };
  await more(screen, "Where it appears");
  const factors = screen.getByRole("group", { name: "Form factors", exact: true });
  await factors.getByLabel("tablet", { exact: true }).uncheck();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("formFactors: [desktop, phone]");
  await expect(page.getByRole("tab", { name: "tablet", exact: true })).toHaveCount(0);
  await factors.getByLabel("tablet", { exact: true }).check();
  await expect(page.getByRole("tab", { name: "tablet", exact: true })).toBeVisible();

  await page.getByRole("treeitem", { name: /^details / }).click();
  const details = page.getByRole("form", { name: "Region · details", exact: true });
  await more(details, "Shown in states");
  await details.getByRole("group", { name: "Shows in", exact: true }).getByLabel("empty", { exact: true }).uncheck();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("in: [editing]");
  await more(details, "Interactions");
  await details.getByRole("button", { name: "Add interaction", exact: true }).click();
  const interaction = details.getByRole("group", { name: "Interaction 1", exact: true });
  await interaction.getByRole("combobox", { name: "Then", exact: true }).selectOption({ label: "Change this screen's state" });
  // Nothing is written until it has the state it needs.
  await expect(interaction).toContainText("Not saved yet.");
  expect((await hostFiles(page))[REGISTRY]).not.toMatch(/trigger:\s*tap/);
  await interaction.getByRole("combobox", { name: "State", exact: true }).selectOption("editing");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toMatch(/(?:"trigger"|trigger):\s*(?:"tap"|tap)(?=[,\s}])/);
  const transition = details.getByRole("combobox", { name: /^Transition/ }).last();
  await transition.fill("slide");
  await transition.press("Enter");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("@token:slide");

  for (const factor of ["phone", "tablet"]) {
    await page.getByRole("tab", { name: factor, exact: true }).click();
    await page.getByRole("button", { name: `Override layout for ${factor}`, exact: true }).click();
    await expect(page.getByRole("tab", { name: `${factor} · override`, exact: true })).toBeVisible();
    await page.getByRole("treeitem", { name: /^details / }).click();
    await more(details, "Interactions");
    await expect(interaction.getByRole("combobox", { name: "Then", exact: true })).toHaveValue("set-state");
    await expect(transition).toHaveValue("slide");

    await page.getByRole("treeitem", { name: /^inherited-row / }).click();
    const instance = page.getByRole("form", { name: "Region · inherited-row", exact: true });
    await more(instance, "Size and style");
    await expect(instance.getByLabel(/^Width/)).toHaveValue("");
    await expect(instance.getByText(/Inherited values.*width 180/)).toBeVisible();
    await more(instance, "Interactions");
    await expect(instance.getByRole("group", { name: "Interaction 1", exact: true }).getByRole("combobox", { name: "When", exact: true })).toHaveValue("long-press");
    await expect(instance.getByRole("group", { name: "Interaction 2", exact: true })).toHaveCount(0);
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
  await more(screen, "Where it appears");
  for (const factor of ["desktop", "phone", "tablet"]) await expect(factors.getByLabel(factor, { exact: true })).toBeChecked();
  await expect(page.getByRole("tab", { name: "phone", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "tablet · override", exact: true }).click();
  await page.getByRole("treeitem", { name: /^details / }).click();
  await more(details, "Interactions");
  await expect(transition).toHaveValue("slide");
  await expectNoAxeViolations(page);
});
