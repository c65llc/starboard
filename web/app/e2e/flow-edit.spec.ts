// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The flow editor (#/flows/<id>/edit) on the example project: the flow
// list, and the Source view: @ autocomplete, live lint markers, the front
// matter's fields, and saving (⌘/Ctrl-S and autosave) through core. The
// Visual view is flow-canvas.spec.ts.

import type { Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { FLOW, travelApp } from "./fixtures/travel-app.ts";
import { changedPaths, coreFormat, cspViolations, expectNoAxeViolations, hostFiles, openFiles } from "./helpers.ts";

const editor = (page: Page) => page.getByRole("textbox", { name: "Markdown of add-activity.md" });
const status = (page: Page) => page.getByRole("status").filter({ hasText: /Saved|Not saved|Saving|kept/ });
const completion = (page: Page, name: RegExp) => page.getByRole("listbox").getByRole("option", { name });
/** body is the editor's text, line breaks kept (textContent joins the lines). */
const body = (page: Page) => editor(page).evaluate((e) => (e as HTMLElement).innerText);

async function openFlow(page: Page, files = travelApp()): Promise<void> {
  await page.goto("./");
  await openFiles(page, files, "travel-app");
  await expect(page.getByRole("link", { name: /^Lint:/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("navigation", { name: "Project" }).getByRole("link", { name: "Flows" }).click();
  await expect(page).toHaveURL(/#\/flows$/);
  await page.getByRole("link", { name: "Add an activity" }).click();
  await expect(page).toHaveURL(/#\/flows\/add-activity\/edit$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add an activity");
  await page.getByRole("button", { name: "Source", exact: true }).click();
  // CodeMirror loads on first use; under a full parallel run that can pass 5 s.
  await expect(editor(page)).toBeVisible({ timeout: 15_000 });
}

/**
 * accept takes the selected completion with Enter, once the list has been
 * showing for longer than CodeMirror's interactionDelay (75 ms, in which
 * Enter is still a newline, so a fast typist does not pick by accident).
 * The wait is on the page's clock, measured from when the list was seen.
 */
async function accept(page: Page): Promise<void> {
  const shown = await page.evaluate(() => performance.now());
  await page.waitForFunction((since) => performance.now() - since > 100, shown);
  await page.keyboard.press("Enter");
}

/** typeAtEnd puts the cursor at the end of the body and types text. */
async function typeAtEnd(page: Page, text: string): Promise<void> {
  await editor(page).focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(text);
}

test("the flow list and the Source view; axe finds nothing, the CSP refuses nothing", async ({ page }) => {
  const csp = cspViolations(page);
  await page.goto("./");
  await openFiles(page, travelApp(), "travel-app");
  await page.getByRole("navigation", { name: "Project" }).getByRole("link", { name: "Flows" }).click();
  const list = page.getByRole("list", { name: "Flows" });
  await expect(list.getByRole("link")).toHaveText([
    "Add an activity",
    "Answer the inbox",
    "Invite a traveller",
    "Join a trip",
    "Look around a trip",
    "Pack for a trip",
    "Plan a trip",
    "Sign up, sign in and sign out",
  ]);
  await expect(list).toContainText("5 steps");
  await expect(list).toContainText("proposed");
  await expectNoAxeViolations(page);

  await page.getByRole("link", { name: "Add an activity" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add an activity");
  const modes = page.getByRole("navigation", { name: "Mode" });
  await expect(modes.getByRole("link", { name: "Edit" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Source", exact: true }).click();
  await expect(editor(page)).toContainText("```starboard-flow", { timeout: 15_000 });
  await expect(editor(page)).not.toContainText("title: Add an activity"); // the front matter is in the fields
  await expect(page.getByRole("group", { name: "Front matter" }).getByLabel("Title", { exact: true })).toHaveValue("Add an activity");

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expectNoAxeViolations(page);

  await modes.getByRole("link", { name: "Walk through" }).click();
  await expect(page).toHaveURL(/#\/flows\/add-activity\/walk$/);
  await expect(modes.getByRole("link", { name: "Walk through" })).toHaveAttribute("aria-current", "page");
  await modes.getByRole("link", { name: "Edit" }).click();
  await expect(page).toHaveURL(/#\/flows\/add-activity\/edit$/);
  expect(csp).toEqual([]);
});

test("autocomplete inserts ref", async ({ page }) => {
  await openFlow(page);
  await typeAtEnd(page, "6. Back on @trip.ti");
  await expect(completion(page, /trip\.timeline/)).toBeVisible();
  await accept(page);
  await page.keyboard.type("#add-");
  await expect(completion(page, /add-activity/)).toBeVisible();
  await accept(page);
  await expect(editor(page)).toContainText("6. Back on @trip.timeline#add-activity");
});

test("unresolved ref underlined", async ({ page }) => {
  // On the page's clock, which stands still from the typing on and moves
  // 1 s: past the linter's 300 ms delay, short of the 1.5 s autosave, so
  // the findings below are the live lint's, whatever the machine's speed.
  await page.clock.install();
  await openFlow(page);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
  await typeAtEnd(page, "6. Then @trip.timeline#nowhere");
  await page.clock.runFor(1_000);
  await page.keyboard.press("Escape"); // close the completion list
  const marked = editor(page).locator(".cm-lintRange-error");
  await expect(marked).toHaveText("@trip.timeline#nowhere");
  const findings = page.getByRole("region", { name: "Findings in this file" });
  await expect(findings).toContainText("ref-unresolved");
  await expect(findings).toContainText("trip.timeline has no region nowhere");
  // Live: nothing was saved for it.
  expect((await hostFiles(page))[FLOW]).not.toContain("nowhere");
});

test("a long flow scrolls inside the editor, which stays within its box", async ({ page }) => {
  const files = travelApp();
  files[FLOW] = `${files[FLOW]}${Array.from({ length: 200 }, (_, i) => `${i + 6}. Line ${i + 1} of a long flow.`).join("\n")}\n`;
  await openFlow(page, files);
  const sizes = await page.locator(".flow-source__editor").evaluate((host) => {
    const editorBox = host.shadowRoot?.querySelector(".cm-editor");
    const scroller = host.shadowRoot?.querySelector(".cm-scroller");
    if (!(editorBox instanceof HTMLElement) || !(scroller instanceof HTMLElement)) throw new Error("no editor in the shadow root");
    return { host: host.clientHeight, editor: editorBox.offsetHeight, scroll: scroller.scrollHeight, view: scroller.clientHeight };
  });
  expect(sizes.editor).toBeLessThanOrEqual(sizes.host);
  expect(sizes.scroll).toBeGreaterThan(sizes.view);
  // The last line is reachable by scrolling the editor, not clipped away.
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await expect(editor(page).getByText("Line 200 of a long flow.")).toBeInViewport();
});

test("save writes formatted file", async ({ page }) => {
  await openFlow(page);
  const before = await hostFiles(page);
  await page.getByRole("group", { name: "Front matter" }).getByLabel("Title", { exact: true }).fill("Add an activity to a day");
  await typeAtEnd(page, "\n\n\n6. Check @trip.timeline#days again.   ");
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(status(page)).toHaveText("Saved · formatted");
  const after = await hostFiles(page);
  // The generated pages follow the flow in the same save.
  expect(changedPaths(before, after).filter((path) => !path.startsWith("docs/flows/generated/"))).toEqual([FLOW]);
  const text = after[FLOW] ?? "";
  expect(text).toContain("title: Add an activity to a day");
  expect(text).toContain("6. Check @trip.timeline#days again.");
  expect(text).toEqual((await coreFormat(page, { ...after }))[FLOW] ?? text);
  expect(text).not.toMatch(/ +\n/);
  // The editor shows what was written.
  await expect.poll(() => body(page)).toContain("6. Check @trip.timeline#days again.\n");
  expect(await body(page)).not.toMatch(/again\. +/);
});

test("autosaves after 1.5 s idle, and not before", async ({ page }) => {
  // Timed on the page's clock, not the wall's: on a slow runner the round
  // trips between the last keystroke and a wall-clock check can take longer
  // than the 1.5 s itself. The clock runs freely while the project loads,
  // then stands still from just before the typing, so the save's timer
  // (session.ts, AUTOSAVE_MS) is due exactly 1.5 s after the last keystroke
  // and moves only when runFor moves it.
  await page.clock.install();
  await openFlow(page);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
  await typeAtEnd(page, "6. Check @trip.timeline#days.");
  await expect(status(page)).toHaveText("Saving…");
  // Typing is all it takes: no button to press as well.
  await expect(page.getByRole("button", { name: /^Save/ })).toHaveCount(0);

  await page.clock.runFor(1_499);
  await page.keyboard.press("Escape"); // close the completion list, which opened on the way
  // The page's clock stands still, so this wall-clock wait only lets a save already begun reach the file.
  await page.waitForTimeout(500);
  expect((await hostFiles(page))[FLOW], "nothing is written within 1.5 s of the last keystroke").not.toContain("6. Check");

  await page.clock.runFor(1);
  await page.clock.resume();
  await expect.poll(async () => (await hostFiles(page))[FLOW], { timeout: 5_000, intervals: [50] }).toContain("6. Check @trip.timeline#days.");
  await expect(status(page)).toHaveText("Saved · formatted");
});

test("⌘/Ctrl-S saves from anywhere in the view, not only the editor", async ({ page }) => {
  await openFlow(page);
  await typeAtEnd(page, "6. Check @trip.timeline#days.");
  await page.keyboard.press("Escape");
  await page.getByRole("navigation", { name: "Flows" }).getByRole("link", { name: "Plan a trip" }).focus();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(status(page)).toHaveText("Saved · formatted");
  expect((await hostFiles(page))[FLOW]).toContain("6. Check @trip.timeline#days.");
});

test("every front matter key has a field; lists save as lists; an emptied required field is held back", async ({ page }) => {
  await openFlow(page);
  const fields = page.getByRole("group", { name: "Front matter" });
  for (const label of ["ID", "Title", "Status", "Entry screen", "Actors", "Platforms"]) {
    await expect(fields.getByLabel(label, { exact: true })).toBeVisible();
  }
  await expect(fields.getByLabel("ID", { exact: true })).toHaveValue("add-activity");
  await fields.getByLabel("Actors", { exact: true }).fill("organizer, member");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(status(page)).toHaveText("Saved · formatted");
  expect((await hostFiles(page))[FLOW]).toMatch(/actors: \[organizer, member\]/);

  const title = fields.getByLabel("Title", { exact: true });
  await title.fill("");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await expect(title).toHaveAccessibleDescription(/Title is required/);
  await page.waitForTimeout(2_000); // past the autosave: still not written
  expect((await hostFiles(page))[FLOW]).toContain("title: Add an activity");
  await expectNoAxeViolations(page);
  await title.fill("Add an activity, again");
  await expect(title).not.toHaveAttribute("aria-invalid", "true");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(status(page)).toHaveText("Saved · formatted");
  expect((await hostFiles(page))[FLOW]).toContain("title: Add an activity, again");
});
