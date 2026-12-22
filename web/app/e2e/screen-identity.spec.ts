// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Renaming and removing a screen from its inspector, on the example project:
// links and flows follow a new ID, removing says what it breaks, and each is
// one step to undo. And a region's name, tidied as it is typed.

import type { Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { cspViolations, expectNoAxeViolations, hostFiles, openExample, pickScreen, REGISTRY } from "./helpers.ts";

const FLOW = "docs/flows/flows/plan-a-trip.md";
const saveStatus = (page: Page) => page.getByRole("status").filter({ hasText: /Saved|Renamed|Removed|Not saved|Undone/ });

async function openIdentity(page: Page): Promise<void> {
  await openExample(page);
  await pickScreen(page, "trip.timeline");
  await page.getByText("Rename or remove", { exact: true }).click();
}

test("a renamed screen keeps its links and flows, and one Undo takes it all back", async ({ page }) => {
  const csp = cspViolations(page);
  await openIdentity(page);
  const before = await hostFiles(page);
  const field = page.getByRole("textbox", { name: "ID", exact: true });
  await expect(field).toHaveValue("trip.timeline");
  await expectNoAxeViolations(page);

  // An ID in use is refused where it is typed.
  await field.fill("trip.map");
  await field.press("Enter");
  await expect(page.getByText("A screen trip.map already exists; choose another ID.")).toBeVisible();
  expect(await hostFiles(page)).toEqual(before);

  await field.fill("trip.agenda");
  await field.press("Enter");
  await expect(page).toHaveURL(/#\/screens\/trip\.agenda$/);
  await expect(saveStatus(page)).toContainText("Renamed to trip.agenda.");
  const after = await hostFiles(page);
  expect(after[REGISTRY]).toContain("  trip.agenda:\n");
  expect(after[REGISTRY]).not.toMatch(/trip\.timeline(?![\w-])/);
  expect(after[FLOW]).toContain("@trip.agenda");
  expect(after[FLOW]).not.toContain("@trip.timeline");
  await expect(page.getByRole("link", { name: /^Lint: 0 errors/ })).toBeVisible();

  await page.keyboard.press("Escape");
  await page.locator("body").press("ControlOrMeta+z");
  await expect(page).toHaveURL(/#\/screens\/trip\.timeline$/);
  await expect.poll(() => hostFiles(page)).toEqual(before);
  expect(csp).toEqual([]);
});

test("removing a screen says first what it breaks; Cancel changes nothing, and Undo brings it back", async ({ page }) => {
  await openIdentity(page);
  const before = await hostFiles(page);
  const open = page.getByRole("button", { name: "Remove screen…" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Remove Timeline?" });
  await expect(dialog).toContainText("will point at nothing");
  await expect(dialog).toContainText("Plan a trip");
  await expectNoAxeViolations(page);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  expect(await hostFiles(page)).toEqual(before);

  await open.click();
  await dialog.getByRole("button", { name: "Remove screen", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(/trip\.timeline/);
  expect((await hostFiles(page))[REGISTRY]).not.toContain("  trip.timeline:\n");

  await page.locator("body").press("ControlOrMeta+z");
  await expect(page).toHaveURL(/#\/screens\/trip\.timeline$/);
  await expect.poll(() => hostFiles(page)).toEqual(before);
});

test("a region's name is tidied to one the file can hold, and one with no letter is refused", async ({ page }) => {
  await openExample(page);
  await pickScreen(page, "trip.timeline");
  await page.getByRole("treeitem", { name: /^add-activity / }).click();
  const form = page.getByRole("form", { name: "Region · add-activity" });
  const name = form.getByLabel("Name", { exact: true });
  await name.fill("123");
  await name.press("Enter");
  await expect(form).toContainText("A name needs a letter, such as save-button.");
  await name.fill("Add Activity Now");
  await name.press("Enter");
  await expect(page.getByRole("form", { name: "Region · add-activity-now" })).toBeVisible();
  expect((await hostFiles(page))[REGISTRY]).toContain("region: add-activity-now");
});
