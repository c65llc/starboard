// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The canvas: the screen's wireframe with an HTML hit layer over it. Clicking
// or arrowing to a region selects it by path, in step with the region tree
// and the inspector; Enter or a double-click edits its label in place; a
// region moves by dragging it, or by M and the arrow keys.

import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { expectNoAxeViolations, hostFiles, openFiles, openFilesGallery, putFile, REGISTRY } from "./helpers.ts";
import { BARE, canvasProject, DUPLICATES, EMPTY, MOVES, NARROW, OVERFLOW, OVERFLOW_REGIONS } from "./fixtures/canvas.ts";

async function openScreen(page: Page, id: string): Promise<void> {
  await page.goto("./");
  await openFiles(page, canvasProject(), "canvas");
  await page.evaluate((s) => {
    location.hash = `#/screens/${s}`;
  }, id);
  await expect(page.getByRole("img", { name: new RegExp(`^Wireframe of ${id.replace(".", "\\.")} `) })).toBeVisible();
}

const canvas = (page: Page) => page.getByRole("listbox", { name: /^Regions of / });
const option = (page: Page, name: RegExp | string) => canvas(page).getByRole("option", { name });
const tree = (page: Page) => page.getByRole("tree", { name: /^Layout/ });
const row = (page: Page, name: string) => tree(page).getByRole("treeitem", { name: new RegExp(`^${name} `) });
const selectedRows = (page: Page): Locator => tree(page).locator('[aria-selected="true"]');

test("clicking a region selects its row in the tree and fills the inspector; the tree selects on the canvas", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  await expect(canvas(page)).toHaveAccessibleName("Regions of Timeline on phone");
  await option(page, /^add-activity /).click();
  await expect(option(page, /^add-activity /)).toHaveAttribute("aria-selected", "true");
  await expect(row(page, "add-activity")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("form", { name: "Region · add-activity" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Selected add-activity" })).toBeVisible();

  // The reverse: the tree's row selects its option.
  const other = tree(page).getByRole("treeitem").first();
  await other.click();
  await expect(canvas(page).locator('[aria-selected="true"]')).toHaveCount(1);
  await expect(option(page, /^add-activity /)).toHaveAttribute("aria-selected", "false");

  // A click on the empty area clears the selection.
  await canvas(page).click({ position: { x: 1, y: 1 }, force: true });
  await expect(canvas(page).locator('[aria-selected="true"]')).toHaveCount(0);
  await expect(selectedRows(page)).toHaveCount(0);
});

test("the wireframe is not drawn again when the selection changes", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  const img = page.getByRole("img", { name: /^Wireframe of trip\.timeline/ });
  const src = await img.getAttribute("src");
  await img.evaluate((el) => el.setAttribute("data-same", "yes"));
  await option(page, /^add-activity /).click();
  await expect(option(page, /^add-activity /)).toHaveAttribute("aria-selected", "true");
  await expect(img).toHaveAttribute("data-same", "yes");
  expect(await img.getAttribute("src")).toBe(src);
  expect(decodeURIComponent(src ?? "")).not.toContain('class="highlight"');
});

test("duplicate names: the second region alone is selected, by its path", async ({ page }) => {
  await openScreen(page, DUPLICATES);
  const same = option(page, /^same /);
  await expect(same).toHaveCount(2);
  await same.nth(1).click();
  await expect(same.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(same.nth(0)).toHaveAttribute("aria-selected", "false");
  await expect(selectedRows(page)).toHaveCount(1);
  await expect(selectedRows(page)).toHaveAttribute("data-path", "layout[1]");
});

test("keyboard: Tab in, Down selects, Enter edits the label, Mod+Z restores it", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  await expect(option(page, /^app-bar /)).toBeVisible();
  const options = canvas(page).getByRole("option");
  await expect(canvas(page).locator('[tabindex="0"]')).toHaveCount(1);
  // Tab from the control before the canvas lands on its one stop; Tab again leaves it.
  await options.first().focus();
  await page.keyboard.press("Shift+Tab");
  await expect(canvas(page).locator(":focus")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(options.first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(canvas(page).locator(":focus")).toHaveCount(0);
  await option(page, /^app-bar /).focus();
  await page.keyboard.press("ArrowDown");
  await expect(options.nth(1)).toBeFocused();
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  const path = await options.nth(1).getAttribute("data-path");
  await expect(selectedRows(page)).toHaveAttribute("data-path", path ?? "");

  await page.keyboard.press("End");
  await expect(options.last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(options.first()).toBeFocused();

  await option(page, /^add-activity /).focus();
  await page.keyboard.press("Enter");
  const input = page.getByRole("textbox", { name: "Label of add-activity" });
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("Add activity");
  await expect(page.getByRole("status").filter({ hasText: "Editing the label of add-activity" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Plan a stop");
  await page.keyboard.press("Enter");
  await expect(input).toHaveCount(0);
  await expect(option(page, /^add-activity /)).toBeFocused();
  await expect(page.getByRole("form", { name: "Region · add-activity" }).getByLabel("Label", { exact: true })).toHaveValue("Plan a stop");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("label: Plan a stop");

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toContain("Plan a stop");
  await expect(page.getByRole("form", { name: "Region · add-activity" }).getByLabel("Label", { exact: true })).toHaveValue("Add activity");
});

test("label editing: Escape cancels, an unchanged label is no edit, double-click opens it", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  const before = (await hostFiles(page))[REGISTRY];
  await option(page, /^add-activity /).dblclick();
  const input = page.getByRole("textbox", { name: "Label of add-activity" });
  await expect(input).toBeFocused();
  await page.keyboard.type(" extra");
  await page.keyboard.press("Escape");
  await expect(input).toHaveCount(0);
  await expect(option(page, /^add-activity /)).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(input).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(input).toHaveCount(0);
  await expect(option(page, /^add-activity /)).toBeFocused();
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

test("Escape clears the selection", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  await option(page, /^add-activity /).click();
  await page.keyboard.press("Escape");
  await expect(canvas(page).locator('[aria-selected="true"]')).toHaveCount(0);
  await expect(selectedRows(page)).toHaveCount(0);
});

test("clipped: a region the layout clips away has no option, and nothing is logged", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await openScreen(page, OVERFLOW);
  await expect(tree(page).getByRole("treeitem")).toHaveCount(OVERFLOW_REGIONS);
  const shown = await canvas(page).getByRole("option").count();
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(OVERFLOW_REGIONS);
  await expect(option(page, new RegExp(`^row-${OVERFLOW_REGIONS} `))).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("switching screens never leaves the old screen's regions on the new image", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  await expect(option(page, /^add-activity /)).toBeVisible();
  await page.evaluate((s) => {
    location.hash = `#/screens/${s}`;
  }, DUPLICATES);
  await expect(canvas(page)).toHaveAccessibleName("Regions of Duplicates on phone");
  await expect(canvas(page).getByRole("option")).toHaveCount(3);
  await expect(option(page, /^add-activity /)).toHaveCount(0);
  await option(page, /^same /).nth(1).click();
  await expect(selectedRows(page)).toHaveAttribute("data-path", "layout[1]");
});

test("End on the last option, then a click in the tree: focus stays in the tree", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  const options = canvas(page).getByRole("option");
  await options.first().focus();
  await page.keyboard.press("End");
  await expect(options.last()).toBeFocused();
  await page.keyboard.press("End");
  await tree(page).getByRole("treeitem").first().click();
  await expect(tree(page).getByRole("treeitem").first()).toBeFocused();
  await expect(options.last()).not.toBeFocused();
});

/**
 * paneScroll is how far the canvas's scroller has scrolled: the window's
 * view pane (the shell scrolls inside it, not the document), or the page.
 */
const paneScroll = (page: Page) =>
  page.evaluate(() => {
    let n: Element | null = document.querySelector(".canvas");
    while (n && !(n.scrollHeight > n.clientHeight && /(auto|scroll)/.test(getComputedStyle(n).overflowY))) n = n.parentElement;
    return n ? n.scrollTop : scrollY;
  });

/** outlineOf is the computed outline colour of el, or of its ::before or ::after ring. */
const outlineOf = (el: Locator, pseudo?: "::before" | "::after") => el.evaluate((node, p) => getComputedStyle(node, p ?? null).outlineColor, pseudo);

/** contrastWithWhite is the WCAG contrast ratio of a computed rgb() colour on white. */
function contrastWithWhite(colour: string): number {
  const m = colour.match(/[\d.]+/g) ?? [];
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r = 0, g = 0, b = 0] = m.map(Number);
  const l = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return 1.05 / (l + 0.05);
}

/** outlineContrast is the contrast on white of el's outline. */
async function outlineContrast(el: Locator): Promise<number> {
  return contrastWithWhite(await outlineOf(el));
}

for (const scheme of ["light", "dark"] as const) {
  test(`the selection, hover and focus outlines hold 3:1 on the white image in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await openScreen(page, "trip.timeline");
    const target = option(page, /^add-activity /);
    await target.hover();
    expect(await outlineContrast(target)).toBeGreaterThanOrEqual(3);
    await target.click();
    await page.mouse.move(0, 0);
    expect(await outlineContrast(target)).toBeGreaterThanOrEqual(3);
    const selectedInk = await outlineOf(target);
    // The focus ring itself, not the selection's: focused and not selected (Escape clears the
    // selection; Tab out and back makes the focus the keyboard's), the option's own outline is it.
    await page.keyboard.press("Escape");
    await expect(target).toHaveAttribute("aria-selected", "false");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    const focusInk = await outlineOf(target);
    // Both inks are neutral (@ruling:chrome-no-accent): focus differs from the
    // selection by geometry, a ring set 2px off the edge where the selection's is on it.
    expect(await target.evaluate((n) => getComputedStyle(n).outlineOffset)).toBe("2px");
    expect(contrastWithWhite(focusInk)).toBeGreaterThanOrEqual(3);
    // Focused and selected: the selection keeps the outline, and the focus ring is drawn
    // outside it (::before) in the same focus ink.
    await page.keyboard.press("ArrowDown");
    const focused = canvas(page).locator(":focus");
    await expect(focused).toHaveAttribute("aria-selected", "true");
    expect(await outlineOf(focused)).toBe(selectedInk);
    expect(await outlineOf(focused, "::before")).toBe(focusInk);
    expect(contrastWithWhite(await outlineOf(focused, "::before"))).toBeGreaterThanOrEqual(3);
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`axe finds nothing on the canvas in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await openScreen(page, "trip.timeline");
    await expectNoAxeViolations(page);
    await option(page, /^add-activity /).click();
    await expectNoAxeViolations(page);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Label of add-activity" })).toBeFocused();
    await expectNoAxeViolations(page);
  });
}

/** The canvas's own live region (the toolbar has one too). */
const status = (page: Page) => page.locator(".canvas > [role=status]");

/** centre is the middle of a locator's box, in page coordinates. */
async function centre(el: Locator): Promise<{ x: number; y: number }> {
  const b = await el.boundingBox();
  if (!b) throw new Error("no box");
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** pickUp presses the mouse on el (scrolled into view first: a library item may be below the fold) and drags it to to in 12 steps, leaving the button down. */
async function pickUp(page: Page, el: Locator, to: { x: number; y: number }): Promise<void> {
  await el.scrollIntoViewIfNeeded();
  const from = await centre(el);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
}

test("dragging a region into a row container moves it there; Mod+Z puts it back", async ({ page }) => {
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY];
  const bar = await option(page, /^bar /).boundingBox();
  if (!bar) throw new Error("no bar");
  await pickUp(page, option(page, /^intro /), { x: bar.x + bar.width - 4, y: bar.y + bar.height / 2 });
  await expect(page.locator(".canvas__drop")).toHaveCount(1);
  await expect(status(page)).toHaveText("Moving intro");
  await expect(page.locator(".canvas__drop--invalid")).toHaveCount(0);
  await expect(page.locator(".canvas__drop")).toHaveAttribute("data-into", "layout[2]");
  await expect(page.locator(".canvas__drop")).not.toHaveClass(/canvas__drop--pending/);
  await page.mouse.up();
  await expect(page.locator(".canvas__drop")).toHaveCount(0);
  await expect(status(page)).toHaveText("Moved intro");

  await expect(row(page, "intro")).toHaveAttribute("data-path", "layout[1].children[2]");
  await expect(row(page, "intro")).toHaveAttribute("aria-selected", "true");
  await expect(option(page, /^intro /)).toHaveAttribute("aria-selected", "true");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toBe(before);
  const registry = (await hostFiles(page))[REGISTRY] ?? "";
  // The file the Source tab edits: intro now ends the bar's children.
  const moved = registry.slice(registry.indexOf(`${MOVES}:`));
  expect(moved.indexOf("region: intro")).toBeGreaterThan(moved.indexOf("region: settings"));
  expect(moved.indexOf("region: intro")).toBeLessThan(moved.indexOf("region: group"));

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(row(page, "intro")).toHaveAttribute("data-path", "layout[0]");
});

test("a drag onto the region's own child shows core's refusal and moves nothing", async ({ page }) => {
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY];
  // The section's own top edge: its one child covers the middle.
  const group = await option(page, /^group /).boundingBox();
  if (!group) throw new Error("no group");
  await page.mouse.move(group.x + 3, group.y + 4);
  await page.mouse.down();
  const inner = await centre(option(page, /^inner /));
  await page.mouse.move(inner.x, inner.y, { steps: 12 });
  const drop = page.locator(".canvas__drop");
  await expect(drop).toHaveClass(/canvas__drop--invalid/);
  await expect(status(page)).toHaveText(/^Can't move here: .*cannot move into itself/);
  // Not by colour alone: the line is dotted, and core's reason is written beside it.
  expect(await drop.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("dotted");
  await expect(page.locator(".canvas__refusal")).toBeVisible();
  await expect(page.locator(".canvas__refusal")).toHaveText(/^Can't move here: .*cannot move into itself/);
  await page.mouse.up();
  await expect(page.locator(".canvas__refusal")).toHaveCount(0);
  await expect(status(page)).toHaveText("Not moved");
  await expect(drop).toHaveCount(0);
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await expect(row(page, "group")).toHaveAttribute("data-path", "layout[3]");
});

test("Escape cancels a drag; a press that barely moves is a click", async ({ page }) => {
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY];
  const bar = await option(page, /^bar /).boundingBox();
  if (!bar) throw new Error("no bar");
  await pickUp(page, option(page, /^intro /), { x: bar.x + bar.width - 4, y: bar.y + bar.height / 2 });
  await expect(page.locator(".canvas__drop")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator(".canvas__drop")).toHaveCount(0);
  await page.mouse.up();
  await expect(status(page)).toHaveText("Not moved");
  expect((await hostFiles(page))[REGISTRY]).toBe(before);

  const at = await centre(option(page, /^outro /));
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 2, at.y + 1);
  await page.mouse.up();
  await expect(option(page, /^outro /)).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".canvas__drop")).toHaveCount(0);
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
});

/** announced presses Down until the live region says text, at most 12 times. */
async function arrowTo(page: Page, text: RegExp): Promise<void> {
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("ArrowDown");
    const said = (await status(page).textContent()) ?? "";
    if (text.test(said)) return;
  }
  throw new Error(`never announced ${String(text)}`);
}

test("keyboard: select, M, arrows to a place, Enter moves it", async ({ page }) => {
  await openScreen(page, MOVES);
  await option(page, /^outro /).click();
  await expect(option(page, /^outro /)).toBeFocused();
  await page.keyboard.press("m");
  await expect(status(page)).toHaveText("Moving outro. Arrow keys choose a place, Enter moves it here, Escape cancels.");
  await arrowTo(page, /^Into bar, position 2 of 3$/);
  await expect(page.locator(".canvas__drop")).toHaveAttribute("data-into", "layout[2]");
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("Moved outro");
  await expect(row(page, "outro")).toHaveAttribute("data-path", "layout[1].children[1]");
  await expect(option(page, /^outro /)).toBeFocused();
  await expect(page.locator(".canvas__drop")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(row(page, "outro")).toHaveAttribute("data-path", "layout[1]");
});

test("keyboard: the Move button enters move mode and Escape leaves it", async ({ page }) => {
  await openScreen(page, MOVES);
  const move = page.getByRole("button", { name: "Move", exact: true });
  await expect(move).toBeDisabled();
  await option(page, /^intro /).click();
  await expect(move).toBeEnabled();
  await move.click();
  await expect(status(page)).toHaveText(/^Moving intro\./);
  await expect(option(page, /^intro /)).toBeFocused();
  const before = (await hostFiles(page))[REGISTRY];
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".canvas__drop")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(status(page)).toHaveText("Not moved");
  await expect(page.locator(".canvas__drop")).toHaveCount(0);
  await expect(option(page, /^intro /)).toHaveAttribute("aria-selected", "true");
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(move).toBeEnabled();
});

/**
 * holdEdits lets core's edit calls go out but keeps their replies from the
 * page until release() is called, so a dry run stays pending exactly as long
 * as the spec says. held() counts the replies kept.
 */
async function holdEdits(page: Page): Promise<void> {
  await page.addInitScript(() => {
    type Hold = { on: boolean; ids: Set<number>; edits: Set<number>; kept: Array<() => void>; sent: number; got: number; release(): void };
    const g = globalThis as unknown as { __hold: Hold; Worker: typeof Worker };
    g.__hold = {
      on: false,
      ids: new Set(),
      edits: new Set(),
      kept: [],
      sent: 0,
      got: 0,
      release() {
        this.on = false;
        const run = this.kept.splice(0);
        for (const f of run) f();
      },
    };
    const Base = g.Worker;
    g.Worker = class extends Base {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        const post = this.postMessage.bind(this) as (...args: unknown[]) => void;
        this.postMessage = ((...args: unknown[]) => {
          const m = args[0] as { type?: string; fn?: string; id?: number } | undefined;
          if (m?.type === "call" && m.fn === "edit" && m.id !== undefined) {
            g.__hold.sent++;
            g.__hold.edits.add(m.id);
            if (g.__hold.on) g.__hold.ids.add(m.id);
          }
          post(...args);
        }) as Worker["postMessage"];
      }
      override addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void {
        if (type !== "message" || typeof listener !== "function") return super.addEventListener(type, listener, options);
        super.addEventListener(
          type,
          (ev: Event) => {
            const d = (ev as MessageEvent).data as { type?: string; id?: number } | undefined;
            if (d?.type === "reply" && d.id !== undefined && g.__hold.ids.has(d.id)) {
              g.__hold.ids.delete(d.id);
              g.__hold.kept.push(() => {
                g.__hold.got++;
                listener.call(this, ev);
              });
              return;
            }
            if (d?.type === "reply" && d.id !== undefined && g.__hold.edits.has(d.id)) g.__hold.got++;
            listener.call(this, ev);
          },
          options,
        );
      }
    } as typeof Worker;
  });
}
const hold = (page: Page, on: boolean) => page.evaluate((v) => void ((globalThis as unknown as { __hold: { on: boolean } }).__hold.on = v), on);
const heldCount = (page: Page) => page.evaluate(() => (globalThis as unknown as { __hold: { kept: unknown[] } }).__hold.kept.length);
/** Every edit call asked of core has been answered, and none is held: what a late answer could have started has started. */
const edited = (page: Page) =>
  page.evaluate(() => {
    const h = (globalThis as unknown as { __hold: { sent: number; got: number; kept: unknown[] } }).__hold;
    return h.sent > 0 && h.sent === h.got && h.kept.length === 0;
  });
const releaseHeld = (page: Page) => page.evaluate(() => (globalThis as unknown as { __hold: { release(): void } }).__hold.release());

test("keyboard: Escape while Enter waits on core's answer cancels the move; the late ok saves nothing", async ({ page }) => {
  await holdEdits(page);
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY];
  await option(page, /^outro /).click();
  await page.keyboard.press("m");
  await expect(status(page)).toHaveText(/^Moving outro\./);
  await hold(page, true);
  await arrowTo(page, /^Into bar, position 2 of 3$/);
  await expect(page.locator(".canvas__drop")).toHaveAttribute("data-into", "layout[2]");
  await page.keyboard.press("Enter");
  // Core's answer for this place is on its way and held: the drop is waiting on it.
  await expect.poll(() => heldCount(page)).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(status(page)).toHaveText("Not moved");
  await hold(page, false);
  await releaseHeld(page);
  // Every answer is in, the one the drop waited on and what it asked next; the frames after are where a save, if there were one, would show.
  await expect.poll(() => edited(page)).toBe(true);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));
  await expect(status(page)).toHaveText("Not moved");
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(row(page, "outro")).toHaveAttribute("data-path", "layout[1]");
});

/** A drop waiting on core's answer, held; returns once the answer is on its way. */
async function dropWaiting(page: Page): Promise<string> {
  await holdEdits(page);
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY] as string;
  await option(page, /^outro /).click();
  await page.keyboard.press("m");
  await expect(status(page)).toHaveText(/^Moving outro\./);
  await hold(page, true);
  await arrowTo(page, /^Into bar, position 2 of 3$/);
  await expect(page.locator(".canvas__drop")).toHaveAttribute("data-into", "layout[2]");
  await page.keyboard.press("Enter");
  await expect.poll(() => heldCount(page)).toBeGreaterThan(0);
  return before;
}
const settle = async (page: Page) => {
  await hold(page, false);
  await releaseHeld(page);
  await expect.poll(() => edited(page)).toBe(true);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));
};

test("leaving the screens view while a drop waits on core's answer: the late ok saves nothing", async ({ page }) => {
  const before = await dropWaiting(page);
  await page.evaluate(() => {
    location.hash = "#/gallery";
  });
  await expect(page).toHaveURL(/#\/gallery$/);
  await expect(canvas(page)).toHaveCount(0);
  await settle(page);
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
});

test("opening another project while a drop waits on core's answer: the late ok changes nothing in it", async ({ page }) => {
  await dropWaiting(page);
  await page.evaluate(() => {
    location.hash = "#/gallery";
  });
  await expect(canvas(page)).toHaveCount(0);
  // Another project with the same screen and paths.
  await openFilesGallery(page, canvasProject(), "other");
  const other = (await hostFiles(page))[REGISTRY];
  await settle(page);
  expect((await hostFiles(page))[REGISTRY]).toBe(other);
  await expect(page.locator('[role="status"]').filter({ hasText: /Saved|Not saved/ })).toHaveCount(0);
});

test("keyboard: after a move, Mod+Z and Mod+Shift+Z keep focus on the canvas, on the region they select", async ({ page }) => {
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY];
  await option(page, /^outro /).click();
  await page.keyboard.press("m");
  await arrowTo(page, /^Into bar, position 2 of 3$/);
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("Moved outro");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toBe(before);
  const moved = (await hostFiles(page))[REGISTRY];

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(row(page, "outro")).toHaveAttribute("data-path", "layout[1]");
  await expect(option(page, /^outro /)).toBeFocused();
  await expect(option(page, /^outro /)).toHaveAttribute("aria-selected", "true");
  // "Moved outro" was about the move undone.
  await expect(status(page)).toHaveText("Selected outro");

  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(moved);
  await expect(row(page, "outro")).toHaveAttribute("data-path", "layout[1].children[1]");
  await expect(option(page, /^outro /)).toBeFocused();
  await expect(option(page, /^outro /)).toHaveAttribute("aria-selected", "true");
});

test("the undo keys still work when nothing has focus", async ({ page }) => {
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY];
  await option(page, /^intro /).click();
  await kind(page, "action").dblclick();
  await expect(row(page, "action")).toHaveCount(1);
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toBe(before);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(row(page, "action")).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test(`axe finds nothing with a refused drop shown in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await openScreen(page, MOVES);
    const group = await option(page, /^group /).boundingBox();
    if (!group) throw new Error("no group");
    await page.mouse.move(group.x + 3, group.y + 4);
    await page.mouse.down();
    const inner = await centre(option(page, /^inner /));
    await page.mouse.move(inner.x, inner.y, { steps: 12 });
    await expect(page.locator(".canvas__refusal")).toBeVisible();
    await expectNoAxeViolations(page);
    await page.mouse.up();
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`axe finds nothing in move mode in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await openScreen(page, MOVES);
    await option(page, /^outro /).click();
    await page.keyboard.press("m");
    await arrowTo(page, /^Into bar, position 1 of 3$/);
    await expect(page.locator(".canvas__drop")).toHaveCount(1);
    await expectNoAxeViolations(page);
  });
}

// The library (the sidebar) offers the kinds the palette above the canvas used to: Enter or a double-click adds one, a drag places it.
const library = (page: Page) => page.getByRole("tree", { name: "Library" });
const kind = (page: Page, name: string) => library(page).getByRole("treeitem", { name, exact: true });
/** kindCentre is a library item's centre, once scrolled into view: the Layout group alone runs below the fold. */
async function kindCentre(page: Page, name: string): Promise<{ x: number; y: number }> {
  await kind(page, name).scrollIntoViewIfNeeded();
  return centre(kind(page, name));
}

test("the library: Enter on a kind adds a region after the selected one, selected; Mod+Z removes it", async ({ page }) => {
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY];
  await option(page, /^intro /).click();
  await kind(page, "action").focus();
  await page.keyboard.press("Enter");
  await expect(row(page, "action")).toHaveAttribute("data-path", "layout[1]");
  await expect(row(page, "action")).toHaveAttribute("aria-selected", "true");
  await expect(option(page, /^action /)).toHaveAttribute("aria-selected", "true");
  await expect(status(page)).toHaveText("Added action");
  await expect(kind(page, "action")).toBeFocused();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toBe(before);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(row(page, "action")).toHaveCount(0);
  await expect(row(page, "intro")).toHaveAttribute("aria-selected", "true");

  // A second of the same kind is named apart; a double-click adds as Enter does.
  await kind(page, "text").dblclick();
  await expect(row(page, "text")).toHaveAttribute("data-path", "layout[1]");
  await kind(page, "text").dblclick();
  await expect(row(page, "text-2")).toHaveAttribute("data-path", "layout[2]");
});

test("the library is a tree with one tab stop; Down, Up, Home and End move along it", async ({ page }) => {
  await openScreen(page, MOVES);
  const items = library(page).getByRole("treeitem");
  expect(await items.count()).toBeGreaterThan(3);
  await expect(library(page).locator('[tabindex="0"]')).toHaveCount(1);
  await kind(page, "column").focus();
  await page.keyboard.press("ArrowDown");
  await expect(kind(page, "row")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(library(page).getByRole("treeitem", { name: /^Layout \d+$/ })).toBeFocused();
  await page.keyboard.press("End");
  await expect(kind(page, "primary-action")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(library(page).getByRole("treeitem", { name: /^Widgets \d+$/ })).toBeFocused();
  await expect(library(page).locator('[tabindex="0"]')).toHaveCount(1);
});

test("dragging a kind from the library into an empty section puts it inside; Mod+Z removes it", async ({ page }) => {
  await openScreen(page, EMPTY);
  const before = (await hostFiles(page))[REGISTRY];
  const hollow = await option(page, /^hollow /).boundingBox();
  if (!hollow) throw new Error("no hollow");
  await pickUp(page, kind(page, "text"), { x: hollow.x + hollow.width / 2, y: hollow.y + hollow.height / 2 });
  await expect(page.locator(".canvas__drop")).toHaveCount(1);
  await expect(page.locator(".canvas__drop")).toHaveAttribute("data-into", "layout[1]");
  await expect(page.locator(".canvas__drop")).not.toHaveClass(/canvas__drop--pending/);
  await expect(page.locator(".canvas__drop--invalid")).toHaveCount(0);
  await expect(status(page)).toHaveText("Adding text");
  await page.mouse.up();
  await expect(status(page)).toHaveText("Added text");
  await expect(row(page, "text")).toHaveAttribute("data-path", "layout[1].children[0]");
  await expect(row(page, "text")).toHaveAttribute("aria-selected", "true");
  await expect(option(page, /^text /)).toHaveAttribute("aria-selected", "true");
  // The release was a drop: one region, not two.
  await expect(tree(page).getByRole("treeitem")).toHaveCount(3);
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toBe(before);

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(row(page, "text")).toHaveCount(0);
});

test("a library drag Escape cancels, and one released off the canvas adds nothing", async ({ page }) => {
  await openScreen(page, EMPTY);
  const before = (await hostFiles(page))[REGISTRY];
  const hollow = await option(page, /^hollow /).boundingBox();
  if (!hollow) throw new Error("no hollow");
  await pickUp(page, kind(page, "text"), { x: hollow.x + hollow.width / 2, y: hollow.y + hollow.height / 2 });
  await expect(page.locator(".canvas__drop")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator(".canvas__drop")).toHaveCount(0);
  await page.mouse.up();
  await expect(status(page)).toHaveText("Not added");
  expect((await hostFiles(page))[REGISTRY]).toBe(before);

  await pickUp(page, kind(page, "text"), { x: 2, y: 2 });
  await page.mouse.up();
  await expect(status(page)).toHaveText("Not added");
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
});

test("a library drag released back at the press point adds nothing", async ({ page }) => {
  await openScreen(page, EMPTY);
  const before = (await hostFiles(page))[REGISTRY];
  const hollow = await option(page, /^hollow /).boundingBox();
  if (!hollow) throw new Error("no hollow");
  const from = await kindCentre(page, "text");
  await pickUp(page, kind(page, "text"), { x: hollow.x + hollow.width / 2, y: hollow.y + hollow.height / 2 });
  await expect(page.locator(".canvas__drop")).toHaveCount(1);
  await page.mouse.move(from.x, from.y, { steps: 12 });
  await page.mouse.up();
  await expect(status(page)).toHaveText("Not added");
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(tree(page).getByRole("treeitem")).toHaveCount(2);
});

test("a library drag cancelled with Escape and released at the press point adds nothing; Enter then still adds", async ({ page }) => {
  await openScreen(page, EMPTY);
  const before = (await hostFiles(page))[REGISTRY];
  const hollow = await option(page, /^hollow /).boundingBox();
  if (!hollow) throw new Error("no hollow");
  const from = await kindCentre(page, "text");
  await pickUp(page, kind(page, "text"), { x: hollow.x + hollow.width / 2, y: hollow.y + hollow.height / 2 });
  await expect(page.locator(".canvas__drop")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator(".canvas__drop")).toHaveCount(0);
  await page.mouse.move(from.x, from.y, { steps: 12 });
  await page.mouse.up();
  await expect(status(page)).toHaveText("Not added");
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(tree(page).getByRole("treeitem")).toHaveCount(2);

  // Enter on the same item adds.
  await kind(page, "text").focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("Added text");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toBe(before);
});

test("a screen with no regions draws an empty canvas, and the library adds a region into it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await openScreen(page, BARE);
  await expect(canvas(page)).toBeVisible();
  await expect(canvas(page).getByRole("option")).toHaveCount(0);
  const before = (await hostFiles(page))[REGISTRY];
  await kind(page, "text").dblclick();
  await expect(status(page)).toHaveText("Added text");
  await expect(canvas(page).getByRole("option")).toHaveCount(1);
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toBe(before);
  expect(errors).toEqual([]);
});

for (const scheme of ["light", "dark"] as const) {
  test(`axe finds nothing with the library shown, and mid-drag, in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await openScreen(page, EMPTY);
    await expectNoAxeViolations(page);
    const hollow = await option(page, /^hollow /).boundingBox();
    if (!hollow) throw new Error("no hollow");
    await pickUp(page, kind(page, "text"), { x: hollow.x + hollow.width / 2, y: hollow.y + hollow.height / 2 });
    await expect(page.locator(".canvas__drop")).toHaveCount(1);
    await expectNoAxeViolations(page);
    await page.mouse.up();
  });
}

test("an undone add is no longer announced, on any region selected after", async ({ page }) => {
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY];
  await option(page, /^intro /).click();
  await kind(page, "action").dblclick();
  await expect(status(page)).toHaveText("Added action");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(row(page, "action")).toHaveCount(0);
  await expect(status(page)).toHaveText("Selected intro");
  // outro now has the path the added region had.
  await option(page, /^outro /).click();
  await expect(status(page)).toHaveText("Selected outro");
});

test("a label edit whose region changes in the files under it ends, labels nothing, and says so", async ({ page }) => {
  await openScreen(page, MOVES);
  await option(page, /^outro /).dblclick();
  const input = page.getByRole("textbox", { name: "Label of outro" });
  await expect(input).toBeFocused();
  // An agent puts a region before intro: outro's path, layout[1], now names intro.
  const was = (await hostFiles(page))[REGISTRY] ?? "";
  const anchor = "      - {region: intro, kind: text, label: Intro}\n      - {region: outro";
  expect(was).toContain(anchor);
  await putFile(page, REGISTRY, was.replace(anchor, `      - {region: lead, kind: text, label: Lead}\n${anchor}`));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(row(page, "lead")).toHaveAttribute("data-path", "layout[0]");
  await expect(input).toHaveCount(0);
  await expect(status(page)).toHaveText("Label not changed: the region changed in the files while you were editing it");
  const now = (await hostFiles(page))[REGISTRY] ?? "";
  expect(now).toContain("{region: intro, kind: text, label: Intro}");
  expect(now).toContain("{region: outro, kind: text, label: Outro}");
});

test("undo goes back to the screen and form factor of the edit, and says where it went", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  const before = (await hostFiles(page))[REGISTRY];
  await page.getByRole("tab", { name: "web-wide · override" }).click();
  await expect(page.getByRole("img", { name: /on web-wide/ })).toBeVisible();
  await kind(page, "text").dblclick();
  await expect(status(page)).toHaveText("Added text");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toBe(before);

  await page.evaluate((s) => {
    location.hash = `#/screens/${s}`;
  }, MOVES);
  await expect(page.getByRole("img", { name: /^Wireframe of demo\.moves / })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page).toHaveURL(/#\/screens\/trip\.timeline$/);
  await expect(page.getByRole("tab", { name: "web-wide · override" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("img", { name: /^Wireframe of trip\.timeline on web-wide/ })).toBeVisible();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(page.locator(".screen-toolbar__status")).toHaveText("Undone on trip.timeline · web-wide");

  await page.evaluate((s) => {
    location.hash = `#/screens/${s}`;
  }, MOVES);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(page).toHaveURL(/#\/screens\/trip\.timeline$/);
  await expect(page.getByRole("tab", { name: "web-wide · override" })).toHaveAttribute("aria-selected", "true");
  await expect(row(page, "text")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".screen-toolbar__status")).toHaveText("Redone on trip.timeline · web-wide");
});

test("undo on the same screen names the form factor it went back to, and the Source tab it left", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  const before = (await hostFiles(page))[REGISTRY];
  await page.getByRole("tab", { name: "web-wide · override" }).click();
  await expect(page.getByRole("img", { name: /on web-wide/ })).toBeVisible();
  await kind(page, "text").dblclick();
  await expect(status(page)).toHaveText("Added text");
  await page.getByRole("tab", { name: "phone", exact: true }).click();
  await expect(page.getByRole("img", { name: /on phone/ })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".screen-toolbar__status")).toHaveText("Undone on web-wide");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before);
  // Already on web-wide: a redo there names nothing.
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(page.locator(".screen-toolbar__status")).toHaveText("Redone");
  await page.getByRole("tab", { name: "Source" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("tab", { name: "web-wide · override" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".screen-toolbar__status")).toHaveText("Undone on web-wide");
});

test("selecting a region named as the one selected is still announced: each says its place among them", async ({ page }) => {
  await openScreen(page, DUPLICATES);
  const same = option(page, /^same /);
  await same.nth(0).click();
  await expect(status(page)).toHaveText("Selected same (1 of 2)");
  await same.nth(1).click();
  await expect(status(page)).toHaveText("Selected same (2 of 2)");
  await option(page, /^group /).click();
  await expect(status(page)).toHaveText("Selected group");
});

test("the label field of a narrow region at the right edge stays inside the stage", async ({ page }) => {
  await openScreen(page, NARROW);
  const stage = page.locator(".canvas__stage");
  const last = option(page, /^tool-8 /);
  const [s, r] = [await stage.boundingBox(), await last.boundingBox()];
  if (!s || !r) throw new Error("no box");
  // The case at issue: the field's least width, from the region's left, would pass the stage's right.
  expect(r.x + 96).toBeGreaterThan(s.x + s.width);
  await last.dblclick();
  const input = page.getByRole("textbox", { name: "Label of tool-8" });
  await expect(input).toBeFocused();
  const b = await input.boundingBox();
  if (!b) throw new Error("no input box");
  expect(b.width).toBeGreaterThanOrEqual(96);
  expect(b.x).toBeGreaterThanOrEqual(s.x);
  expect(b.x + b.width).toBeLessThanOrEqual(s.x + s.width + 0.5);
  expect(b.y + b.height).toBeLessThanOrEqual(s.y + s.height + 0.5);
  // It still edits that region's label.
  await input.fill("Tools");
  await input.press("Enter");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("{region: tool-8, kind: action, label: Tools}");
});

test("two quick library adds add two regions: the second waits for the first to be drawn", async ({ page }) => {
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY];
  await option(page, /^intro /).click();
  // Both double-clicks in one task: the second lands while the first is still saving.
  await kind(page, "text").evaluate((b: HTMLElement) => {
    b.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    b.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  });
  await expect(row(page, "text")).toHaveAttribute("data-path", "layout[1]");
  await expect(row(page, "text-2")).toHaveAttribute("data-path", "layout[2]");
  await expect(row(page, "text-2")).toHaveAttribute("aria-selected", "true");
  await expect(status(page)).toHaveText("Added text-2");
  // One undo step each.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(row(page, "text-2")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before);
});

/** touchEvent sends a touch's pointer event of type at at: to on when given, else to the window, where the canvas hears moves and the release. */
async function touchEvent(page: Page, type: string, at: { x: number; y: number }, on?: Locator): Promise<void> {
  const init = { pointerId: 7, pointerType: "touch", isPrimary: true, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1, clientX: at.x, clientY: at.y, bubbles: true, cancelable: true };
  if (on) await on.dispatchEvent(type, init);
  else await page.evaluate(([t, i]) => window.dispatchEvent(new PointerEvent(t as string, i as PointerEventInit)), [type, init] as const);
}

test("touch: a long press on a region picks it up, and dragging it moves it", async ({ page }) => {
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY];
  const from = await centre(option(page, /^intro /));
  const bar = await option(page, /^bar /).boundingBox();
  if (!bar) throw new Error("no bar");
  await touchEvent(page, "pointerdown", from, option(page, /^intro /));
  // Held still: once the long press is over the region is picked up (no move needed).
  await expect(status(page)).toHaveText("Moving intro");
  const to = { x: bar.x + bar.width - 4, y: bar.y + bar.height / 2 };
  for (let i = 1; i <= 6; i++) await touchEvent(page, "pointermove", { x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 });
  await expect(page.locator(".canvas__drop")).toHaveAttribute("data-into", "layout[2]");
  await expect(page.locator(".canvas__drop")).not.toHaveClass(/canvas__drop--pending/);
  await touchEvent(page, "pointerup", to);
  await expect(status(page)).toHaveText("Moved intro");
  await expect(row(page, "intro")).toHaveAttribute("data-path", "layout[1].children[2]");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toBe(before);
});

test.describe("touch, with Chromium's touch input", () => {
  test.use({ hasTouch: true, viewport: { width: 900, height: 420 } });

  test("a long press then a drag moves the region; the page does not scroll under it", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Input.dispatchTouchEvent is Chromium's (CDP)");
    await openScreen(page, MOVES);
    await option(page, /^outro /).scrollIntoViewIfNeeded();
    const before = (await hostFiles(page))[REGISTRY];
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", at?: { x: number; y: number }) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at.x, y: at.y }] : [] });
    const from = await centre(option(page, /^intro /));
    const bar = await option(page, /^bar /).boundingBox();
    if (!bar) throw new Error("no bar");
    const scrolled = await paneScroll(page);
    await touch("touchStart", from);
    await expect(status(page)).toHaveText("Moving intro");
    const to = { x: bar.x + bar.width - 4, y: bar.y + bar.height / 2 };
    for (let i = 1; i <= 8; i++) await touch("touchMove", { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 });
    await expect(page.locator(".canvas__drop")).toHaveAttribute("data-into", "layout[2]");
    await touch("touchEnd");
    await expect(status(page)).toHaveText("Moved intro");
    expect(await paneScroll(page)).toBe(scrolled);
    await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toBe(before);
  });

  test("a touch that moves at once over a region scrolls the page, and moves nothing", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Input.dispatchTouchEvent is Chromium's (CDP)");
    await openScreen(page, MOVES);
    const before = (await hostFiles(page))[REGISTRY];
    await option(page, /^intro /).scrollIntoViewIfNeeded();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", at?: { x: number; y: number }) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at.x, y: at.y }] : [] });
    const from = await centre(option(page, /^outro /));
    const scrolled = await paneScroll(page);
    await touch("touchStart", from);
    for (let i = 1; i <= 10; i++) await touch("touchMove", { x: from.x, y: from.y - i * 15 });
    await touch("touchEnd");
    await expect.poll(() => paneScroll(page)).toBeGreaterThan(scrolled);
    await expect(page.locator(".canvas--moving")).toHaveCount(0);
    await expect(status(page)).not.toHaveText(/^Moving/);
    expect((await hostFiles(page))[REGISTRY]).toBe(before);
  });
});

test("a library press that ends in no drop, or is cancelled, leaves Enter on the item working", async ({ page }) => {
  await openScreen(page, EMPTY);
  const before = (await hostFiles(page))[REGISTRY];
  const button = kind(page, "text");
  const at = await centre(button);
  const down = { pointerId: 9, pointerType: "touch", isPrimary: true, button: 0, buttons: 1, clientX: at.x, clientY: at.y, bubbles: true, cancelable: true };
  const away = { x: 2, y: 2 }; // off the canvas
  const send = (type: string, p: { x: number; y: number }) =>
    page.evaluate(([t, i]) => window.dispatchEvent(new PointerEvent(t as string, i as PointerEventInit)), [type, { ...down, button: type === "pointermove" ? -1 : 0, buttons: type === "pointermove" ? 1 : 0, clientX: p.x, clientY: p.y }] as const);

  // A drag cancelled by the browser (pointercancel): no click follows.
  await button.dispatchEvent("pointerdown", down);
  await send("pointermove", away);
  await send("pointercancel", away);
  await expect(status(page)).toHaveText("Not added");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("Added text");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toBe(before);
  // The source write precedes the asynchronous drawing; stale drawings reject drags (#150).
  await expect(page.locator(".canvas__stage")).not.toHaveAttribute("aria-busy", "true");

  // Restored file bytes precede the redraw; stale geometry refuses a new drag (#157).
  await expect(page.locator(".canvas__stage")).not.toHaveAttribute("aria-busy", "true");
  // A drag released with no click after it (as some browsers do): the next Enter still adds.
  await button.dispatchEvent("pointerdown", down);
  await send("pointermove", away);
  await send("pointerup", away);
  await expect(status(page)).toHaveText("Not added");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("Added text");
});

test("the library: Space on a kind adds a region, once, as Enter does", async ({ page }) => {
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY];
  await option(page, /^intro /).click();
  await kind(page, "action").focus();
  await page.keyboard.press("Space");
  await expect(status(page)).toHaveText("Added action");
  await expect(row(page, "action")).toHaveAttribute("data-path", "layout[1]");
  await expect(row(page, "action")).toHaveAttribute("aria-selected", "true");
  await expect(row(page, "action-2")).toHaveCount(0);
  await expect(kind(page, "action")).toBeFocused();
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).not.toBe(before);
});

/**
 * refuseInserts makes core refuse every insertRegion edit, as it would a
 * place it does not allow: the worker's answer to each such call is turned
 * into core's refusal before the page sees it. Core refuses no place the
 * canvas offers a library kind today, so this is how the canvas's side of a
 * refusal is seen.
 */
async function refuseInserts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const g = globalThis as unknown as { Worker: typeof Worker };
    const refused = new Set<number>();
    const Base = g.Worker;
    g.Worker = class extends Base {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        const post = this.postMessage.bind(this) as (...args: unknown[]) => void;
        this.postMessage = ((...args: unknown[]) => {
          const m = args[0] as { type?: string; fn?: string; id?: number; arg?: string } | undefined;
          if (m?.type === "call" && m.fn === "edit" && m.id !== undefined && m.arg?.includes('"insertRegion"')) refused.add(m.id);
          post(...args);
        }) as Worker["postMessage"];
      }
      override addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void {
        if (type !== "message" || typeof listener !== "function") return super.addEventListener(type, listener, options);
        super.addEventListener(
          type,
          (ev: Event) => {
            const d = (ev as MessageEvent).data as { type?: string; id?: number } | undefined;
            if (d?.type === "reply" && d.id !== undefined && refused.delete(d.id)) {
              const error = "op 0 (insertRegion): invalid edit: nothing may be added here in this test";
              listener.call(this, new MessageEvent("message", { data: { type: "reply", id: d.id, ok: false, error } }));
              return;
            }
            listener.call(this, ev);
          },
          options,
        );
      }
    } as typeof Worker;
  });
}

test("a library drag over a place core refuses says Can't add here, with core's reason, and adds nothing", async ({ page }) => {
  await refuseInserts(page);
  await openScreen(page, EMPTY);
  const before = (await hostFiles(page))[REGISTRY];
  const hollow = await option(page, /^hollow /).boundingBox();
  if (!hollow) throw new Error("no hollow");
  await pickUp(page, kind(page, "text"), { x: hollow.x + hollow.width / 2, y: hollow.y + hollow.height / 2 });
  const drop = page.locator(".canvas__drop");
  await expect(drop).toHaveClass(/canvas__drop--invalid/);
  await expect(status(page)).toHaveText("Can't add here: nothing may be added here in this test");
  await expect(page.locator(".canvas__refusal")).toHaveText("Can't add here: nothing may be added here in this test");
  await page.mouse.up();
  await expect(status(page)).toHaveText("Not added");
  await expect(drop).toHaveCount(0);
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(tree(page).getByRole("treeitem")).toHaveCount(2);
});

test("keyboard: a drop whose place is passed over before core answers it is superseded: Not moved, nothing saved", async ({ page }) => {
  await holdEdits(page);
  await openScreen(page, MOVES);
  const before = (await hostFiles(page))[REGISTRY];
  await option(page, /^outro /).click();
  await page.keyboard.press("m");
  await expect(status(page)).toHaveText(/^Moving outro\./);
  await hold(page, true);
  // The first place is asked of core, its answer held: the next place chosen waits behind it.
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => heldCount(page)).toBe(1);
  await page.keyboard.press("ArrowDown");
  const waiting = await page.locator(".canvas__drop").getAttribute("data-index");
  // Enter drops on the waiting place; a third place chosen before core answers supersedes its question.
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await expect(status(page)).toHaveText("Not moved");
  await expect(page.locator(".canvas__drop")).toHaveCount(0);
  expect(waiting).not.toBeNull();
  await settle(page);
  await expect(status(page)).toHaveText("Not moved");
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
  await expect(row(page, "outro")).toHaveAttribute("data-path", "layout[1]");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

/** holdDraws keeps core's renderLayout replies from the page while drawsHeld(page, true), until releaseDraws. */
async function holdDraws(page: Page): Promise<void> {
  await page.addInitScript(() => {
    type Hold = { on: boolean; ids: Set<number>; kept: Array<() => void>; release(): void };
    const g = globalThis as unknown as { __draws: Hold; Worker: typeof Worker };
    g.__draws = {
      on: false,
      ids: new Set(),
      kept: [],
      release() {
        this.on = false;
        for (const f of this.kept.splice(0)) f();
      },
    };
    const Base = g.Worker;
    g.Worker = class extends Base {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        const post = this.postMessage.bind(this) as (...args: unknown[]) => void;
        this.postMessage = ((...args: unknown[]) => {
          const m = args[0] as { type?: string; fn?: string; id?: number } | undefined;
          if (m?.type === "call" && m.fn === "renderLayout" && m.id !== undefined && g.__draws.on) g.__draws.ids.add(m.id);
          post(...args);
        }) as Worker["postMessage"];
      }
      override addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void {
        if (type !== "message" || typeof listener !== "function") return super.addEventListener(type, listener, options);
        super.addEventListener(
          type,
          (ev: Event) => {
            const d = (ev as MessageEvent).data as { type?: string; id?: number } | undefined;
            if (d?.type === "reply" && d.id !== undefined && g.__draws.ids.delete(d.id)) {
              g.__draws.kept.push(() => listener.call(this, ev));
              return;
            }
            listener.call(this, ev);
          },
          options,
        );
      }
    } as typeof Worker;
  });
}
const drawsHeld = (page: Page, on: boolean) => page.evaluate((v) => void ((globalThis as unknown as { __draws: { on: boolean } }).__draws.on = v), on);
const heldDraws = (page: Page) => page.evaluate(() => (globalThis as unknown as { __draws: { kept: unknown[] } }).__draws.kept.length);
const releaseDraws = (page: Page) => page.evaluate(() => (globalThis as unknown as { __draws: { release(): void } }).__draws.release());

test("after an edit on the screen, until it is drawn again, the last drawing's options answer nothing", async ({ page }) => {
  await holdDraws(page);
  await openScreen(page, MOVES);
  await option(page, /^intro /).click();
  await drawsHeld(page, true);
  // An add after intro: every path after it moves on one, under the last drawing's boxes.
  await kind(page, "action").dblclick();
  await expect(status(page)).toHaveText("Added action");
  await expect.poll(() => heldDraws(page)).toBe(1);
  await expect(page.locator(".canvas__stage")).toHaveAttribute("aria-busy", "true");
  const selected = () => selectedRows(page).getAttribute("data-path");
  expect(await selected()).toBe("layout[1]");
  const before = (await hostFiles(page))[REGISTRY];

  // A click, the keys, a double-click and a drag on the old boxes: none selects, edits or moves.
  const old = canvas(page).locator('[data-path="layout[2]"]');
  await old.click();
  expect(await selected()).toBe("layout[1]");
  await canvas(page).locator('[data-path="layout[0]"]').focus();
  for (const key of ["ArrowDown", "End", "Escape", "Enter", "m"]) {
    await page.keyboard.press(key);
    expect(await selected(), key).toBe("layout[1]");
  }
  await expect(page.getByRole("textbox", { name: /^Label of / })).toHaveCount(0);
  await old.dblclick();
  await expect(page.getByRole("textbox", { name: /^Label of / })).toHaveCount(0);
  await pickUp(page, old, await centre(canvas(page).locator('[data-path="layout[0]"]')));
  await expect(page.locator(".canvas__drop")).toHaveCount(0);
  await page.mouse.up();
  await expect(status(page)).not.toHaveText(/^Moving|^Moved|^Not moved|^Editing/);
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
  expect(await selected()).toBe("layout[1]");

  // Drawn again, they answer.
  await releaseDraws(page);
  await expect(page.locator(".canvas__stage")).not.toHaveAttribute("aria-busy", "true");
  await option(page, /^outro /).click();
  await expect(status(page)).toHaveText("Selected outro");
  expect(await selected()).toBe("layout[2]");
});

test("the canvas's live region is the one element its status locator finds, wherever the canvas shows", async ({ page }) => {
  await openScreen(page, "trip.timeline");
  // The page has other live regions (the toolbar's, the theme's, the toasts'): the locator is the canvas's alone.
  expect(await page.getByRole("status").count()).toBeGreaterThan(1);
  await expect(status(page)).toHaveCount(1);
  await page.getByRole("tab", { name: "web-wide · override" }).click();
  await expect(page.getByRole("img", { name: /on web-wide/ })).toBeVisible();
  await expect(status(page)).toHaveCount(1);
  await page.evaluate((s) => {
    location.hash = `#/screens/${s}`;
  }, MOVES);
  await expect(page.getByRole("img", { name: /^Wireframe of demo\.moves / })).toBeVisible();
  await expect(status(page)).toHaveCount(1);
  await option(page, /^outro /).click();
  await page.keyboard.press("m");
  await expect(status(page)).toHaveCount(1);
  await expect(status(page)).toHaveText(/^Moving outro\./);
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    location.hash = "#/gallery";
  });
  await expect(canvas(page)).toHaveCount(0);
  await expect(status(page)).toHaveCount(0);
});
