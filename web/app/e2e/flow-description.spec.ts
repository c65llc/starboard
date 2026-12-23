// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The flow's description in SprigEdit (src/flows/sprig.ts): Markdown edited
// as it reads, written to the flow's file as Markdown.

import type { Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { FLOW, travelApp } from "./fixtures/travel-app.ts";
import { cspViolations, expectNoAxeViolations, hostFiles, openFiles } from "./helpers.ts";

const offered = (page: Page, name: string) => page.getByRole("listbox", { name: "Completions" }).getByRole("option", { name });
/** choose waits for the choice and takes it: the list ignores Enter just after it opens, as that may be meant for the text. */
async function choose(page: Page, name: string): Promise<void> {
  await expect(offered(page, name)).toHaveAttribute("aria-selected", "true");
  await offered(page, name).click();
}
const editor = (page: Page) => page.getByRole("textbox", { name: "Description", exact: true });

/** written is the description the flow's file holds: what is between its front matter and its path. */
async function written(page: Page): Promise<string> {
  const text = (await hostFiles(page))[FLOW] ?? "";
  return /^---\n[\s\S]*?\n---\n([\s\S]*?)---\n\n```starboard-flow\n/.exec(text)?.[1]?.trim() ?? "";
}

async function openFlow(page: Page, files = travelApp()): Promise<void> {
  await page.goto("./");
  await openFiles(page, files, "travel-app");
  await expect(page.getByRole("link", { name: /^Lint:/ })).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => {
    location.hash = "#/flows/add-activity/edit";
  });
  await expect(editor(page)).toBeVisible({ timeout: 30_000 });
}

/** startOver empties the description and leaves the cursor in it. */
async function startOver(page: Page): Promise<void> {
  await editor(page).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
}

test("typing Markdown shows it as it reads and saves it as Markdown", async ({ page }) => {
  const csp = cspViolations(page);
  await openFlow(page);
  await startOver(page);
  await page.keyboard.type("Someone adds a **museum** to a day.");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- It has opening hours");
  await expect.poll(() => written(page)).toBe("Someone adds a **museum** to a day.\n\n- It has opening hours");
  await expect(editor(page)).toContainText("Someone adds a museum to a day.");
  // Before axe, which itself puts a style in a page that has a stylesheet in a shadow root.
  expect(csp).toEqual([]);
  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expectNoAxeViolations(page);
});

test("@ offers screens, and # a screen's regions; the reference is written whole", async ({ page }) => {
  await openFlow(page);
  await startOver(page);
  await page.keyboard.type("Starts on @timel");
  await choose(page, "trip.timeline");
  await expect.poll(() => written(page)).toBe("Starts on @trip.timeline");
  await page.keyboard.type(" and uses @activity.add#pla");
  await choose(page, "activity.add#place");
  await expect.poll(() => written(page)).toBe("Starts on @trip.timeline and uses @activity.add#place");
  await expect(editor(page).locator(".cm-au-mention")).toHaveText(["@trip.timeline", "@activity.add#place"]);
});

test("undo in the editor takes back the typing, and the file follows", async ({ page }) => {
  await openFlow(page);
  const before = await written(page);
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Extra");
  await expect.poll(() => written(page)).toBe(`${before} Extra`);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => written(page)).toBe(before);
});

test("a rule typed in the description never splits the file's sections", async ({ page }) => {
  await openFlow(page);
  const before = (await hostFiles(page))[FLOW] ?? "";
  await startOver(page);
  await page.keyboard.type("Above");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("---");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Below");
  await expect.poll(() => written(page)).toContain("Below");
  const after = (await hostFiles(page))[FLOW] ?? "";
  expect(after.slice(after.indexOf("```starboard-flow"))).toBe(before.slice(before.indexOf("```starboard-flow")));
});

test("the description is a plain text field when the editor cannot load", async ({ page }) => {
  await page.route(/amicus_editor.*\.wasm/, (route) => route.abort());
  await openFlow(page);
  await expect(page.getByText(/^The formatted editor could not load/)).toBeVisible();
  await editor(page).fill("Plain **Markdown**");
  await expect.poll(() => written(page)).toBe("Plain **Markdown**");
});
