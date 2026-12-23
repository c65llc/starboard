// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The flow editor's Visual view (#/flows/<id>/edit) on the example project:
// the canvas (drags, and the buttons and keys that do the same), the
// inspector, the description and the steps, each written to the flow's file
// through core. What the file says is what is checked: the cards arrange
// themselves, so where one was dropped is nowhere but in the flow.

import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { FLOW, travelApp } from "./fixtures/travel-app.ts";
import { cspViolations, expectNoAxeViolations, hostFiles, openFiles } from "./helpers.ts";

const card = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const inspector = (page: Page) => page.getByRole("complementary", { name: "Inspector" });
const step = (page: Page, n: number) => page.getByRole("textbox", { name: `Step ${n}, what the person does` });

/** section is one part of the flow's file: its path, or its steps. */
async function section(page: Page, part: "path" | "steps"): Promise<string> {
  const text = (await hostFiles(page))[FLOW] ?? "";
  const [, path = "", steps = ""] = /```starboard-flow\n([\s\S]*?)```\n(?:\n---\n\n)?([\s\S]*)$/.exec(text) ?? [];
  return part === "path" ? path : steps;
}

/** steadyBox is where el is once it has stopped moving: the cards slide to their new places. */
async function steadyBox(el: Locator) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await el.boundingBox());
      const isSteady = now === last;
      last = now;
      return isSteady;
    })
    .toBe(true);
  const box = await el.boundingBox();
  if (!box) throw new Error("not drawn");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}

async function drag(page: Page, from: Locator, to: Locator | { x: number; y: number }): Promise<void> {
  await from.scrollIntoViewIfNeeded();
  const a = await steadyBox(from);
  const b = "x" in to ? to : await steadyBox(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
}

async function openFlow(page: Page, files = travelApp()): Promise<void> {
  await page.goto("./");
  await openFiles(page, files, "travel-app");
  await expect(page.getByRole("link", { name: /^Lint:/ })).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => {
    location.hash = "#/flows/add-activity/edit";
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add an activity");
}

test("the canvas shows each screen and move; axe finds nothing, the CSP refuses nothing", async ({ page }) => {
  const csp = cspViolations(page);
  await openFlow(page);
  await expect(card(page, "Timeline")).toContainText("Start", { timeout: 30_000 });
  await expect(card(page, "Add activity").getByRole("button")).toHaveText([/Add activity/, "Place", "Save", "Add a move"]);
  await expect(card(page, "Find a place")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/mermaid/i);
  await expect(page.getByRole("textbox", { name: "Description", exact: true })).toBeVisible();
  expect(csp).toEqual([]);
  await expectNoAxeViolations(page);
  await card(page, "Add activity").getByRole("button", { name: "Place, goes to Find a place" }).click();
  await expect(inspector(page).getByLabel("Goes to")).toHaveValue(/activity\.place-search/);
  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expectNoAxeViolations(page);
});

test("a dot dragged to a card makes a move, and dragged again leads it elsewhere", async ({ page }) => {
  await openFlow(page);
  await drag(page, card(page, "Find a place").locator(".flow-card__dot--add"), card(page, "Timeline"));
  await expect.poll(() => section(page, "path")).toContain("@activity.place-search\n  -> @activity.add\n  -> @trip.timeline\n");
  await expect(inspector(page).getByRole("heading", { level: 2 }).first()).toHaveText("Move from Find a place");
  await drag(page, card(page, "Add activity").getByTitle("Drag to where this goes").first(), card(page, "Timeline"));
  await expect.poll(() => section(page, "path")).toContain("#place -> @trip.timeline\n");
});

test("a dot dropped on blank canvas asks where it goes", async ({ page }) => {
  await openFlow(page);
  const canvas = (await steadyBox(page.locator(".flow-visual__canvas"))).box;
  await drag(page, card(page, "Find a place").locator(".flow-card__dot--add"), { x: canvas.x + 12, y: canvas.y + 12 });
  const picker = page.getByRole("dialog");
  await expect(picker.getByRole("searchbox")).toBeFocused();
  await page.keyboard.type("checkl");
  await page.keyboard.press("Enter");
  await expect.poll(() => section(page, "path")).toContain("  -> @trip.checklist\n");
  await expect(card(page, "Checklist")).toBeVisible();
});

test("a screen dropped on a line goes between its ends, and undo takes it back", async ({ page }) => {
  await openFlow(page);
  await steadyBox(card(page, "Add activity"));
  const before = (await hostFiles(page))[FLOW];
  const middle = await page.locator("[data-line]").first().evaluate((el) => {
    const line = el as SVGPathElement;
    const at = line.getPointAtLength(line.getTotalLength() / 2);
    const m = line.getScreenCTM();
    if (!m) throw new Error("not drawn");
    return { x: at.x * m.a + m.e, y: at.y * m.d + m.f };
  });
  // Every part scrolls in its own box, never the page.
  expect(await page.locator(".window").evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  await drag(page, page.getByRole("button", { name: /^Day trip\.day ?, add to the flow$/ }), middle);
  await expect.poll(() => section(page, "path")).toContain("#add-activity -> @trip.day\n");
  expect(await section(page, "path")).toMatch(/@trip\.day\n {2}(#\S+ )?-> @activity\.add\n/);
  await page.getByRole("heading", { level: 1 }).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await hostFiles(page))[FLOW]).toBe(before);
  await expect(card(page, "Day")).toHaveCount(0);
});

test("Escape ends a drag and changes nothing", async ({ page }) => {
  await openFlow(page);
  const dot = await steadyBox(card(page, "Find a place").locator(".flow-card__dot--add"));
  const to = await steadyBox(card(page, "Timeline"));
  const before = (await hostFiles(page))[FLOW];
  await page.mouse.move(dot.x, dot.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(card(page, "Find a place").getByRole("button")).toHaveCount(3);
  expect((await hostFiles(page))[FLOW]).toBe(before);
});

test("everything a drag does, the keyboard does", async ({ page }) => {
  await openFlow(page);
  await steadyBox(card(page, "Add activity"));
  // A move, from the list a card opens.
  await card(page, "Find a place").getByRole("button", { name: "Add a move from Find a place" }).press("Enter");
  await page.keyboard.type("something");
  await page.keyboard.press("Enter");
  await expect.poll(() => section(page, "path")).toContain('-> "Something happens"\n');
  // Its order, and its condition.
  const move = card(page, "Find a place").getByRole("button", { name: "Then, goes to Something happens" });
  await move.press("Alt+ArrowUp");
  await expect.poll(() => section(page, "path")).toContain('@activity.place-search\n  -> "Something happens"\n  -> @activity.add\n');
  await inspector(page).getByLabel("Only when").fill("there is no signal");
  await page.keyboard.press("Tab");
  await expect.poll(() => section(page, "path")).toContain('-> "Something happens" when "there is no signal"\n');
  // And away again.
  await card(page, "Find a place").getByRole("button", { name: "when there is no signal, goes to Something happens" }).press("Delete");
  await expect.poll(() => section(page, "path")).not.toContain("no signal");
  await card(page, "Something happens").getByRole("button").first().press("Delete");
  await expect.poll(() => section(page, "path")).not.toContain("Something happens");
});

test("a step says where it happens and what the person does, and the two agree", async ({ page }) => {
  await openFlow(page);
  await expect(step(page, 1)).toHaveValue("Tap @trip.timeline#add-activity.");
  await page.getByRole("combobox", { name: "Step 2, uses" }).selectOption("day");
  await expect(step(page, 2)).toHaveValue("Name it in @activity.add#day.");
  await expect.poll(() => section(page, "steps")).toContain("2. Name it in @activity.add#day.\n");

  // Typed, with @ completion.
  await page.getByRole("button", { name: "Add step" }).click();
  await expect(step(page, 6)).toBeFocused();
  await step(page, 6).fill("Back on @trip.ti");
  await expect(page.getByRole("listbox").getByRole("option", { name: /trip\.timeline/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.type("#da");
  await page.getByRole("listbox").getByRole("option", { name: "days" }).click();
  await expect(step(page, 6)).toHaveValue("Back on @trip.timeline#days");
  await expect(page.getByRole("combobox", { name: "Step 6, screen" })).toHaveValue("trip.timeline");
  await expect.poll(() => section(page, "steps")).toContain("6. Back on @trip.timeline#days\n");

  await page.getByRole("button", { name: "Add otherwise to step 6" }).click();
  await expect(page.getByRole("textbox", { name: "Step 6, otherwise 1" })).toBeFocused();
  await page.keyboard.type("If the day is full, it says so.");
  await expect.poll(() => section(page, "steps"), { timeout: 10_000 }).toContain("6. Back on @trip.timeline#days\n   - If the day is full, it says so.\n");
});

test("steps move by their handle: dragged, or with the arrow keys", async ({ page }) => {
  await openFlow(page);
  await step(page, 3).scrollIntoViewIfNeeded();
  const handle = (n: number) => page.getByRole("button", { name: `Move step ${n}`, exact: true });
  const third = await steadyBox(handle(3));
  await drag(page, handle(2), { x: third.x, y: third.y + 24 });
  await expect.poll(() => section(page, "steps")).toContain("2. Choose the day in @activity.add#day.\n3. Name it in @activity.add#title.\n");
  await expect(handle(3)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => section(page, "steps")).toContain("2. Name it in @activity.add#title.\n3. Choose the day");
  await expect(handle(2)).toBeFocused();
});

test("a step with no words is held back and said so, and is not lost", async ({ page }) => {
  await openFlow(page);
  await step(page, 2).fill("");
  await expect(step(page, 2)).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("status").filter({ hasText: "Not saved: step 2 has no words." })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+s");
  expect(await section(page, "steps")).toContain("2. Name it in @activity.add#title.\n");
  await step(page, 2).fill("Give it a name.");
  await page.keyboard.press("ControlOrMeta+s");
  await expect.poll(() => section(page, "steps")).toContain("2. Give it a name.\n");
});

test("a screen the text names and the flow does not visit is offered to it", async ({ page }) => {
  await openFlow(page);
  await step(page, 5).fill("Tap @activity.add#save, then see @trip.checklist.");
  const drift = page.getByRole("status").filter({ hasText: "which the flow does not visit" });
  await expect(drift).toContainText("Checklist");
  await drift.getByRole("button", { name: "Add to the flow" }).click();
  await expect.poll(() => section(page, "path")).toContain("-> @trip.checklist\n");
  await expect(drift).toHaveCount(0);
});

test("a card's state is offered for a screen that has only one", async ({ page }) => {
  const files = travelApp();
  const screens = "docs/flows/screens.yaml";
  const title = "    title: Find a place\n";
  expect(files[screens]).toContain(title);
  files[screens] = (files[screens] ?? "").replace(title, `${title}    states: [empty]\n`);
  await openFlow(page, files);
  await card(page, "Find a place").getByRole("button", { name: /^Find a place/ }).click({ timeout: 30_000 });
  const state = inspector(page).getByRole("combobox", { name: "State" });
  await state.selectOption("empty");
  await expect.poll(() => section(page, "path")).toContain("@activity.place-search~empty\n");
  await state.selectOption({ label: "Any" });
  await expect.poll(() => section(page, "path")).not.toContain("~empty");
});

test("a flow in the older format is converted when asked, and says all it said", async ({ page }) => {
  const files = travelApp();
  const [head = ""] = (files[FLOW] ?? "").split("**Goal:**");
  files[FLOW] = `${head}**Goal:** put something on one day.\n\n\`\`\`mermaid\nflowchart LR\n  timeline["@trip.timeline"] -->|add| add["@activity.add"]\n\`\`\`\n\n## Steps\n\n1. Tap @trip.timeline#add-activity.\n`;
  await openFlow(page, files);
  await page.getByRole("button", { name: "Convert this flow" }).click();
  await expect(card(page, "Add activity")).toBeVisible({ timeout: 30_000 });
  const text = (await hostFiles(page))[FLOW] ?? "";
  expect(text).toContain("**Goal:** put something on one day.\n\n---\n\n```starboard-flow\n@trip.timeline\n");
  expect(text).toContain("---\n\n1. Tap @trip.timeline#add-activity.\n");
  expect(text).not.toContain("mermaid");
});

test("a line of the flow that can't be read is never lost: Source puts it right", async ({ page }) => {
  const files = travelApp();
  files[FLOW] = (files[FLOW] ?? "").replace("  #place -> @activity.place-search\n", "  #place goes to @activity.place-search\n");
  await openFlow(page, files);
  await expect(page.getByRole("heading", { name: "Part of this flow can’t be read" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("main")).toContainText("write a move as #region -> @screen");
  await expect(card(page, "Timeline")).toHaveCount(0);
  await expectNoAxeViolations(page);
  await page.getByRole("button", { name: "Open Source" }).click();
  await page.getByRole("region", { name: "Findings in this file" }).getByRole("button", { name: /Line \d+/ }).first().click();
  await expect(page.getByRole("textbox", { name: "Markdown of add-activity.md" })).toBeFocused();
});
