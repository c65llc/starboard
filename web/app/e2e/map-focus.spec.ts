// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Focus, on the app map: with a level of 1 or 2 steps and a centred screen,
// the map shows only that screen's neighbourhood. A pick (a click, Space, a
// panel link, a Find result) re-centres and pushes the address; under
// Picks, arrow keys select without re-laying out; under Every selection
// they re-centre too and replace the address. All screens and Escape show
// the full map. The address carries the view (#/map/<id>?steps=n).

import type { Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { largeProject, SCREENS } from "./fixtures/large-project.ts";
import { travelApp } from "./fixtures/travel-app.ts";
import { cspViolations, expectNoAxeViolations, hostFiles, openFiles, putFile, REGISTRY } from "./helpers.ts";

const map = (page: Page) => page.getByRole("group", { name: "App map" });
const node = (page: Page, id: string) => map(page).locator(`a[data-id="${id}"]`);
const find = (page: Page) => page.getByRole("combobox", { name: "Find a screen" });
const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("data-id") ?? document.activeElement?.tagName);
const drawn = (page: Page) => map(page).locator("a.map-node").evaluateAll((as) => as.map((a) => a.getAttribute("data-id") ?? "").sort());
const historyLength = (page: Page) => page.evaluate(() => history.length);
const CENTRE = "trip.timeline";

/**
 * chooseLevel picks a Focus level from the keyboard: the radio focused, then
 * Space. A click is not used: WebKit does not focus a clicked radio, and
 * under load a WebKit check() once failed with "Clicking the checkbox did
 * not change its state". The radio is returned, focused and checked.
 */
async function chooseLevel(page: Page, name: "All" | "1 step" | "2 steps") {
  const radio = page.getByRole("radio", { name });
  await radio.focus();
  await page.keyboard.press(" ");
  await expect(radio).toBeChecked();
  return radio;
}

type Links = [string, string][];

/** Opens the example on the full map (nothing centred), and reads every link it draws; all is every screen's ID, as the full map shows them. */
/**
 * Counts the layout worker's (ELK's) requests and replies, from before the
 * app runs. elkjs answers each message with one, so the two equal is the
 * positive signal that every layout asked for has come back: a late one,
 * and whatever it would have released, has had its chance.
 */
async function watchLayouts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const g = globalThis as unknown as { __layouts: { sent: number; got: number }; Worker: typeof Worker };
    g.__layouts = { sent: 0, got: 0 };
    const Base = g.Worker;
    g.Worker = class extends Base {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (!String(url).includes("elk-worker")) return;
        const post = this.postMessage.bind(this) as (...args: unknown[]) => void;
        this.postMessage = ((...args: unknown[]) => {
          g.__layouts.sent++;
          post(...args);
        }) as Worker["postMessage"];
        this.addEventListener("message", () => g.__layouts.got++);
      }
    };
  });
}

/** Waits until every layout asked for has come back, and the frame and effects after the last have run. */
async function layoutsSettled(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    const l = (globalThis as unknown as { __layouts: { sent: number; got: number } }).__layouts;
    return l.sent > 0 && l.sent === l.got;
  })).toBe(true);
  await afterEffects(page);
}

/** Two frames and a task: a render's effects (Preact runs them after paint) have run, and any layout they ask for is posted. */
const afterEffects = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));

async function openMap(page: Page): Promise<Links> {
  await watchLayouts(page);
  await page.goto("./");
  await openFiles(page, travelApp(), "travel-app");
  await expect(page.getByRole("link", { name: /^Lint:/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("navigation", { name: "Project" }).getByRole("link", { name: "App map" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("App map");
  await expect(node(page, CENTRE)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-edge]")).toHaveCount(33); // the pairs its 49 links join
  everyId.set(page, await drawn(page));
  return page.locator("[data-edge]").evaluateAll((es) => es.map((e) => [e.getAttribute("data-from") ?? "", e.getAttribute("data-to") ?? ""] as [string, string]));
}

/** The screens within steps links of id, either way: what graph.ts's neighbourhood keeps. */
function hood(links: Links, id: string, steps: number): string[] {
  const seen = new Set([id]);
  let ring = [id];
  for (let i = 0; i < steps; i++) {
    const next: string[] = [];
    for (const u of ring)
      for (const [a, b] of links) {
        const v = a === u ? b : b === u ? a : null;
        if (v !== null && !seen.has(v)) {
          seen.add(v);
          next.push(v);
        }
      }
    ring = next;
  }
  return [...seen].sort();
}

const everyId = new WeakMap<Page, string[]>();
/** Every screen on the full map, as openMap found it. */
const allIds = (page: Page) => everyId.get(page) ?? [];

test("focus at 1 step shows exactly the neighbourhood", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  const total = await map(page).locator("a.map-node").count();
  // At 1 step (the default) with nothing centred, the map is whole and says why.
  await expect(page.getByRole("radio", { name: "1 step" })).toBeChecked();
  await expect(page.getByText(/^Every screen is shown\. Choose one/)).toBeVisible();
  await expect(page.locator(".map__count")).toHaveText(`${total} screens · 49 links`);
  await expectNoAxeViolations(page);

  await node(page, CENTRE).click();
  await expect(page).toHaveURL(/#\/map\/trip\.timeline\?steps=1$/);
  const want = hood(links, CENTRE, 1);
  await expect.poll(() => drawn(page)).toEqual(want);
  await expect(node(page, CENTRE)).toHaveAttribute("aria-current", "true");
  await expect(page.locator(".map__count")).toHaveText(`${want.length} of ${total} screens: 1 step from trip.timeline`);
  await expect(page.getByText(/^Every screen is shown\. Choose one/)).toHaveCount(0);
  // The table says what is drawn: only the kept screens' links.
  await page.getByText("Every link as a table").click();
  const rows = page.locator(".map-table tbody tr");
  await expect(rows.first()).toBeVisible();
  const froms = await rows.locator("td:first-child").evaluateAll((tds) => tds.map((t) => t.textContent ?? ""));
  for (const f of froms) expect(want).toContain(f);

  // 2 steps, from the control: it replaces the address and is remembered.
  const before = await historyLength(page);
  await chooseLevel(page, "2 steps");
  await expect(page).toHaveURL(/#\/map\/trip\.timeline\?steps=2$/);
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 2));
  expect(await historyLength(page)).toBe(before);
  expect(await page.evaluate(() => localStorage.getItem("starboard.map.focusLevel"))).toBe("2");
  // All: the whole map, the centre still selected.
  await chooseLevel(page, "All");
  await expect(page).toHaveURL(/#\/map\/trip\.timeline\?steps=0$/);
  await expect.poll(() => drawn(page)).toEqual(allIds(page));
  await expect(node(page, CENTRE)).toHaveAttribute("aria-current", "true");
  await expect(page.locator(".map__count")).toHaveText(`${total} screens · 49 links`);
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("clicking a neighbour or Space on it re-centres; Back returns", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  await node(page, CENTRE).click();
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  const next = "trip.map";
  expect(hood(links, CENTRE, 1)).toContain(next);
  await node(page, next).click();
  await expect(page).toHaveURL(/#\/map\/trip\.map\?steps=1$/);
  await expect.poll(() => drawn(page)).toEqual(hood(links, next, 1));
  await expect(node(page, next)).toHaveAttribute("aria-current", "true");

  // Space on a screen reached by Tab (focus), not by a click: the keyboard's pick.
  const third = hood(links, next, 1).find((id) => id !== next && id !== CENTRE) ?? "";
  await node(page, third).focus();
  await expect(node(page, third)).toHaveAttribute("aria-current", "true");
  await expect(page).toHaveURL(/#\/map\/trip\.map\?steps=1$/); // focus alone does not re-centre
  await page.keyboard.press(" ");
  await expect(page).toHaveURL(new RegExp(`#/map/${third.replace(/\./g, "\\.")}\\?steps=1$`));
  await expect.poll(() => drawn(page)).toEqual(hood(links, third, 1));
  await expect(node(page, third)).toBeFocused();
  await expectNoAxeViolations(page);

  // Back and Forward retrace the walk, and with focus in the map it follows the centre.
  await page.goBack();
  await expect(page).toHaveURL(/#\/map\/trip\.map\?steps=1$/);
  await expect.poll(() => drawn(page)).toEqual(hood(links, next, 1));
  await expect(node(page, next)).toHaveAttribute("aria-current", "true");
  await expect.poll(() => focused(page)).toBe(next);
  await page.goForward();
  await expect(node(page, third)).toHaveAttribute("aria-current", "true");
  await expect.poll(() => focused(page)).toBe(third);
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/#\/map\/trip\.timeline\?steps=1$/);
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  await expect(node(page, CENTRE)).toHaveAttribute("aria-current", "true");
  await expect.poll(() => focused(page)).toBe(CENTRE);
  expect(csp).toEqual([]);
});

test("Back to another centre with focus outside the map leaves focus where it is", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  await node(page, CENTRE).click();
  // Laid out before the next click, so that click lands on the screen where it is drawn now.
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  await node(page, "trip.map").click();
  await expect.poll(() => drawn(page)).toEqual(hood(links, "trip.map", 1));
  await find(page).focus();
  await page.goBack();
  await expect(node(page, CENTRE)).toHaveAttribute("aria-current", "true");
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  await expect(find(page)).toBeFocused();
  expect(csp).toEqual([]);
});

test("under Picks arrow keys select without re-laying out", async ({ page }) => {
  const csp = cspViolations(page);
  // Every message to a worker, the layout's (ELK's) among them: a new layout is asked for with one.
  await page.addInitScript(() => {
    const w = globalThis as unknown as { __posts: number };
    w.__posts = 0;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: Parameters<Worker["postMessage"]>) {
      w.__posts++;
      return post.apply(this, args);
    } as Worker["postMessage"];
  });
  const posts = () => page.evaluate(() => (globalThis as unknown as { __posts: number }).__posts);
  const links = await openMap(page);
  await node(page, CENTRE).click();
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  const boxes = () => map(page).locator("a.map-node").evaluateAll((as) => as.map((a) => `${a.getAttribute("data-id")} ${(a as HTMLElement).style.cssText}`).sort());
  const was = await boxes();
  const length = await historyLength(page);
  // Settled: the click's layout is in, so any later message is the arrow's doing.
  await layoutsSettled(page);
  const sent = await posts();
  expect(sent).toBeGreaterThan(0);
  await page.keyboard.press("ArrowRight");
  const moved = await focused(page);
  expect(moved).not.toBe(CENTRE);
  await expect(node(page, moved ?? "")).toHaveAttribute("aria-current", "true");
  await expect(node(page, CENTRE)).not.toHaveAttribute("aria-current", "true");
  // The arrow's render and its effects have run: a layout, had one been asked for, would have been posted by now.
  await afterEffects(page);
  expect(await posts()).toBe(sent);
  await layoutsSettled(page);
  expect(await posts()).toBe(sent);
  expect(await boxes()).toEqual(was);
  await expect(page).toHaveURL(/#\/map\/trip\.timeline\?steps=1$/);
  expect(await historyLength(page)).toBe(length);
  await expect(page.locator(".map__count")).toHaveText(/: 1 step from trip\.timeline$/);
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("under Every selection an arrow key re-centres and keeps focus", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  const recentre = page.getByRole("combobox", { name: "Focus moves" });
  await expect(recentre).toHaveValue("picks");
  await recentre.selectOption({ label: "With every arrow key too" });
  expect(await page.evaluate(() => localStorage.getItem("starboard.map.recentre"))).toBe("every");
  await node(page, CENTRE).click();
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  const length = await historyLength(page);
  await page.keyboard.press("ArrowRight");
  const moved = (await focused(page)) ?? "";
  expect(moved).not.toBe(CENTRE);
  // The arrow replaces the address: moving around does not flood history.
  await expect(page).toHaveURL(new RegExp(`#/map/${moved.replace(/\./g, "\\.")}\\?steps=1$`));
  expect(await historyLength(page)).toBe(length);
  await expect.poll(() => drawn(page)).toEqual(hood(links, moved, 1));
  await expect(node(page, moved)).toHaveAttribute("aria-current", "true");
  await expect(node(page, moved)).toBeFocused();
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("All screens and Escape show the full map; Back returns to the focused view", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  const all = allIds(page);
  await expect(page.getByRole("link", { name: "All screens" })).toHaveCount(0);
  await node(page, CENTRE).click();
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  await page.getByRole("link", { name: "All screens" }).click();
  await expect(page).toHaveURL(/#\/map$/);
  await expect.poll(() => drawn(page)).toEqual(all);
  await expect(map(page).locator('[aria-current="true"]')).toHaveCount(0);
  // The level is kept for the next centre.
  await expect(page.getByRole("radio", { name: "1 step" })).toBeChecked();
  await page.goBack();
  await expect(page).toHaveURL(/#\/map\/trip\.timeline\?steps=1$/);
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  await expect(node(page, CENTRE)).toHaveAttribute("aria-current", "true");

  // Escape pushes the full map too.
  await node(page, CENTRE).focus();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/#\/map$/);
  await expect.poll(() => drawn(page)).toEqual(all);
  await expect(map(page).locator('[aria-current="true"]')).toHaveCount(0);
  // Escape pushed: Back is the focused view, not the full map All screens left behind.
  await page.goBack();
  await expect(page).toHaveURL(/#\/map\/trip\.timeline\?steps=1$/);
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  await expect(node(page, CENTRE)).toHaveAttribute("aria-current", "true");
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("a shared #/map/<id>?steps=2 shows 2 steps and leaves the saved level", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  // 1 step is the default: choosing it means choosing another first.
  await chooseLevel(page, "2 steps");
  await chooseLevel(page, "1 step");
  expect(await page.evaluate(() => localStorage.getItem("starboard.map.focusLevel"))).toBe("1");
  await page.goto(`./#/map/${CENTRE}?steps=2`);
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 2));
  await expect(page.getByRole("radio", { name: "2 steps" })).toBeChecked();
  await expect(page.locator(".map__count")).toHaveText(/: 2 steps from trip\.timeline$/);
  expect(await page.evaluate(() => localStorage.getItem("starboard.map.focusLevel"))).toBe("1");
  // Typed without steps, the address takes the saved level.
  await page.goto(`./#/map/${CENTRE}`);
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  await expect(page.getByRole("radio", { name: "1 step" })).toBeChecked();
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("Find reaches a screen outside the neighbourhood and re-centres on it", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  await node(page, CENTRE).click();
  const near = hood(links, CENTRE, 1);
  await expect.poll(() => drawn(page)).toEqual(near);
  const far = allIds(page).find((id) => !hood(links, CENTRE, 1).includes(id) && !hood(links, CENTRE, 1).some((n) => hood(links, n, 1).includes(id)));
  if (!far) throw new Error("every screen is within 2 steps of the centre");
  await expect(node(page, far)).toHaveCount(0);
  await find(page).fill(far);
  await page
    .getByRole("listbox", { name: "Find a screen" })
    .getByRole("option")
    .filter({ has: page.locator("code", { hasText: new RegExp(`^${far.replace(/\./g, "\\.")}$`) }) })
    .click();
  await expect(page).toHaveURL(new RegExp(`#/map/${far.replace(/\./g, "\\.")}\\?steps=1$`));
  await expect.poll(() => drawn(page)).toEqual(hood(links, far, 1));
  await expect(node(page, far)).toHaveAttribute("aria-current", "true");
  await expect.poll(() => focused(page)).toBe(far);
  await expectNoAxeViolations(page);
  await page.goBack();
  await expect(page).toHaveURL(/#\/map\/trip\.timeline\?steps=1$/);
  await expect.poll(() => drawn(page)).toEqual(near);
  await expect(node(page, CENTRE)).toHaveAttribute("aria-current", "true");
  expect(csp).toEqual([]);
});

test("a centred screen that disappears falls back to all screens", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  const gone = "trip.map";
  await node(page, gone).click();
  await expect.poll(() => drawn(page)).toEqual(hood(links, gone, 1));
  // Under Picks an arrow moves the selection away from the centre.
  await page.keyboard.press("ArrowRight");
  const moved = (await focused(page)) ?? "";
  expect(moved).not.toBe(gone);
  await expect(node(page, moved)).toHaveAttribute("aria-current", "true");

  const registry = (await hostFiles(page))[REGISTRY] ?? "";
  const start = registry.indexOf(`  ${gone}:\n`);
  const end = registry.indexOf("\n  trip.packing:\n");
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const length = await historyLength(page);
  await putFile(page, REGISTRY, registry.slice(0, start) + registry.slice(end + 1));
  // The app looks for changes on disk when the window gains focus.
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page).toHaveURL(/#\/map$/);
  const rest = allIds(page).filter((id) => id !== gone);
  await expect.poll(() => drawn(page)).toEqual(rest);
  expect(await historyLength(page)).toBe(length);
  // The selection the arrow made is still on the map, so it stays.
  await expect(node(page, moved)).toHaveAttribute("aria-current", "true");
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

/** The panel's link counts, from its headings, and the status line's announcement. */
async function panelSays(page: Page, id: string): Promise<{ out: string; into: string; status: string }> {
  const panel = page.getByRole("region", { name: "Selected screen" });
  await expect(panel.getByRole("heading", { name: id })).toBeVisible();
  const status = page.getByRole("status").filter({ hasText: new RegExp(`^Selected ${id.replace(/\./g, "\\.")}`) });
  await expect(status).toHaveCount(1);
  return {
    out: await panel.locator("#map-out").innerText(),
    into: await panel.locator("#map-in").innerText(),
    status: await status.innerText(),
  };
}

test("the panel describes the screen, not the view; its link out of the view re-centres there", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  const near = hood(links, CENTRE, 1);
  // A screen at the neighbourhood's edge: in it, with a link out to a screen outside it.
  const edge = near.find((n) => n !== CENTRE && links.some(([a, b]) => a === n && !near.includes(b)));
  const out = links.find(([a, b]) => a === edge && !near.includes(b))?.[1];
  if (!edge || !out) throw new Error("no screen at the edge of the neighbourhood");
  // On the full map (nothing centred), selecting it by focus, which does not re-centre.
  await node(page, edge).focus();
  const full = await panelSays(page, edge);

  await node(page, CENTRE).click();
  await expect.poll(() => drawn(page)).toEqual(near);
  // Selected without re-centring, as an arrow under Picks does.
  await node(page, edge).focus();
  await expect(node(page, edge)).toHaveAttribute("aria-current", "true");
  await expect(page).toHaveURL(/#\/map\/trip\.timeline\?steps=1$/);
  expect(await panelSays(page, edge)).toEqual(full);
  await expectNoAxeViolations(page);

  // Its link to a screen outside the view is a pick: the map re-centres there and focuses it.
  await expect(node(page, out)).toHaveCount(0);
  await page
    .getByRole("region", { name: "Selected screen" })
    .getByRole("list", { name: /^Links out/ })
    .getByRole("button", { name: new RegExp(`→ ${out.replace(/\./g, "\\.")}$`) })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`#/map/${out.replace(/\./g, "\\.")}\\?steps=1$`));
  await expect.poll(() => drawn(page)).toEqual(hood(links, out, 1));
  await expect(node(page, out)).toHaveAttribute("aria-current", "true");
  await expect.poll(() => focused(page)).toBe(out);
  expect(csp).toEqual([]);
});

test("an arrow pressed while a pick's layout is made does not lose keyboard focus", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  // A screen whose right-hand neighbour on the full map is outside its own neighbourhood, so the new layout drops it.
  let from = "";
  for (const id of allIds(page)) {
    await node(page, id).focus();
    await page.keyboard.press("ArrowRight");
    const to = (await focused(page)) ?? "";
    if (to !== id && !hood(links, id, 1).includes(to)) {
      from = id;
      break;
    }
  }
  if (!from) throw new Error("no screen whose right-hand neighbour is two steps away");
  await expect(page).toHaveURL(/#\/map$/);
  await node(page, from).focus();
  // Space, then the arrow in the same task: before the address changes, while the old layout is drawn.
  const movedTo = await node(page, from).evaluate((a) => {
    const key = (k: string, el: Element) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    key(" ", a);
    key("ArrowRight", a);
    return document.activeElement?.getAttribute("data-id") ?? "";
  });
  expect(hood(links, from, 1)).not.toContain(movedTo);
  await expect.poll(() => drawn(page)).toEqual(hood(links, from, 1));
  // Focus is on a drawn screen, the selected one, not lost to the page.
  await expect.poll(() => focused(page)).toBe(from);
  await expect(node(page, from)).toHaveAttribute("aria-current", "true");
  await expect(page).toHaveURL(new RegExp(`#/map/${from.replace(/\./g, "\\.")}\\?steps=1$`));
  expect(csp).toEqual([]);
});

test("a lower level that drops the selected screen selects the centre and leaves focus on the control", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  await node(page, CENTRE).click();
  await chooseLevel(page, "2 steps");
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 2));
  const far = hood(links, CENTRE, 2).find((id) => !hood(links, CENTRE, 1).includes(id));
  if (!far) throw new Error("nothing two steps from the centre");
  await node(page, far).focus(); // selected, not centred
  await expect(node(page, far)).toHaveAttribute("aria-current", "true");
  const one = await chooseLevel(page, "1 step");
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  await expect(node(page, CENTRE)).toHaveAttribute("aria-current", "true");
  await expect(one).toBeFocused();
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

/**
 * findThenBack chooses id in Find and goes back (steps entries) in the same
 * task, so the history move lands before the choice's layout comes, while
 * its focus request waits.
 */
async function findThenBack(page: Page, id: string, steps = 1): Promise<void> {
  await page.evaluate(
    ([query, back]) =>
      new Promise<void>((resolve) => {
        const input = document.querySelector<HTMLInputElement>('input[role="combobox"][aria-controls]') as HTMLInputElement;
        input.focus();
        input.value = query;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        const ready = () => {
          const first = document.querySelector('[role="option"] code');
          if (first?.textContent !== query) return false;
          input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
          history.go(-back);
          resolve();
          return true;
        };
        if (ready()) return;
        const watch = new MutationObserver(() => {
          if (ready()) watch.disconnect();
        });
        watch.observe(document.body, { subtree: true, childList: true, characterData: true });
      }),
    [id, steps] as const,
  );
}

test("Back before a Find choice is drawn returns to the centre before it, and the choice takes nothing", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  await node(page, CENTRE).click();
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  const far = allIds(page).find((id) => !hood(links, CENTRE, 1).includes(id));
  if (!far) throw new Error("every screen is next to the centre");
  await findThenBack(page, far);
  await expect(page).toHaveURL(/#\/map\/trip\.timeline\?steps=1$/);
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  // The choice's own layout, asked for before Back, has come back too: it took nothing.
  await layoutsSettled(page);
  await expect(node(page, CENTRE)).toHaveAttribute("aria-current", "true");
  await expect(node(page, far)).toHaveCount(0);
  expect(await focused(page)).not.toBe(far);
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("going back past a Find choice before it is drawn wins, though the restored view shows the choice", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  await node(page, CENTRE).click();
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  const next = "trip.map";
  await node(page, next).click();
  await expect.poll(() => drawn(page)).toEqual(hood(links, next, 1));
  // Outside trip.map's neighbourhood, so choosing it waits for a layout; inside trip.timeline's, two entries back.
  const target = hood(links, CENTRE, 1).find((id) => !hood(links, next, 1).includes(id));
  if (!target) throw new Error("no screen near trip.timeline and away from trip.map");
  await findThenBack(page, target, 2);
  await expect(page).toHaveURL(/#\/map\/trip\.timeline\?steps=1$/);
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  // Every layout asked for has come back, a late one with them, and released nothing.
  await layoutsSettled(page);
  await expect(node(page, CENTRE)).toHaveAttribute("aria-current", "true");
  await expect(node(page, target)).not.toHaveAttribute("aria-current", "true");
  expect(await focused(page)).not.toBe(target);
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("Back to the full map before a Find choice is drawn leaves nothing selected", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  await expect(page).toHaveURL(/#\/map$/);
  const target = "activity.detail";
  expect(allIds(page)).toContain(target);
  await findThenBack(page, target);
  await expect(page).toHaveURL(/#\/map$/);
  await expect.poll(() => drawn(page)).toEqual(allIds(page));
  await layoutsSettled(page);
  await expect(map(page).locator('[aria-current="true"]')).toHaveCount(0);
  expect(await focused(page)).not.toBe(target);
  expect(links.length).toBeGreaterThan(0);
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("a Find choice dropped by Back does not come back with Forward", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  await node(page, CENTRE).click();
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  const far = allIds(page).find((id) => !hood(links, CENTRE, 1).includes(id));
  if (!far) throw new Error("every screen is next to the centre");
  await findThenBack(page, far);
  await expect(page).toHaveURL(/#\/map\/trip\.timeline\?steps=1$/);
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  await find(page).focus();
  // Forward to the choice's own centre: its layout comes, and the old request must not act on it.
  await page.evaluate(() => history.forward());
  await expect(page).toHaveURL(new RegExp(`#/map/${far.replace(/\./g, "\\.")}\\?steps=1$`));
  await expect.poll(() => drawn(page)).toEqual(hood(links, far, 1));
  await layoutsSettled(page);
  await expect(find(page)).toBeFocused();
  expect(await focused(page)).not.toBe(far);
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("a Find choice made just after Back is drawn takes keyboard focus", async ({ page }) => {
  const csp = cspViolations(page);
  const links = await openMap(page);
  await node(page, CENTRE).click();
  await expect.poll(() => drawn(page)).toEqual(hood(links, CENTRE, 1));
  const next = "trip.map";
  await node(page, next).click();
  await expect.poll(() => drawn(page)).toEqual(hood(links, next, 1));
  const target = allIds(page).find((id) => !hood(links, CENTRE, 1).includes(id) && !hood(links, next, 1).includes(id));
  if (!target) throw new Error("no screen away from both centres");
  // The choice is open in Find, ready for Enter.
  await find(page).fill(target);
  await expect(page.getByRole("listbox", { name: "Find a screen" }).getByRole("option").first().locator("code")).toHaveText(target);
  // Back, then Enter as soon as Back has rendered: in a microtask queued by
  // the hashchange, after the app's own listener has set the route and its
  // render's microtask is queued, and before the effects of that render run.
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('input[role="combobox"][aria-controls]') as HTMLInputElement;
    addEventListener(
      "hashchange",
      () =>
        queueMicrotask(() =>
          queueMicrotask(() => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))),
        ),
      { once: true },
    );
    history.back();
  });
  await expect(page).toHaveURL(new RegExp(`#/map/${target.replace(/\./g, "\\.")}\\?steps=1$`));
  await expect.poll(() => drawn(page)).toEqual(hood(links, target, 1));
  await expect.poll(() => focused(page)).toBe(target);
  await expect(node(page, target)).toHaveAttribute("aria-current", "true");
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});

test("a map with too many lines to follow opens on the start screen's links; All screens shows the rest, and Focus All opens there", async ({ page }) => {
  test.slow(); // a 300-screen project to open and lint
  // What each layout asks of ELK's worker: its message carries the graph.
  await page.addInitScript(() => {
    const sizes: number[] = ((window as unknown as { __layouts: number[] }).__layouts = []);
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, message: unknown, ...rest: []) {
      if ((message as { cmd?: string } | null)?.cmd === "layout") sizes.push((JSON.stringify(message).match(/"width"/g) ?? []).length);
      return post.call(this, message, ...rest);
    };
  });
  await page.goto("./");
  await openFiles(page, largeProject(), "large");
  await expect(page.getByRole("link", { name: /errors?, \d+ warnings?/ })).toBeVisible({ timeout: 60_000 });
  const openTab = (name: string) => page.getByRole("navigation", { name: "Project" }).getByRole("link", { name, exact: true }).click();
  await openTab("App map");
  const count = page.locator(".map__count");
  await expect(count).toHaveText(new RegExp(`of ${SCREENS} screens: 1 step from `), { timeout: 60_000 });
  await expect(map(page).locator('a.map-node[aria-current="true"]')).toHaveCount(1);
  // Only the neighbourhood was laid out: the whole map would have held the worker first.
  const layouts = await page.evaluate(() => (window as unknown as { __layouts: number[] }).__layouts);
  expect(layouts.length).toBeGreaterThan(0);
  expect(Math.max(...layouts)).toBeLessThan(SCREENS);
  await page.getByRole("link", { name: "All screens" }).click();
  await expect(map(page).locator("a.map-node")).toHaveCount(SCREENS, { timeout: 60_000 });
  // Opened with the problems listed over it, it keeps them listed.
  await openTab("Flows");
  await expect(map(page)).toHaveCount(0); // the map itself is made again
  await page.evaluate(() => (location.hash = "#/map?problems"));
  await expect(page).toHaveURL(/#\/map\/[^?]+\?steps=1&problems$/);
  await expect(page.getByRole("dialog", { name: "All problems" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "All problems" })).toHaveCount(0);
  await chooseLevel(page, "All");
  await openTab("Flows");
  await openTab("App map");
  await expect(map(page).locator("a.map-node")).toHaveCount(SCREENS, { timeout: 60_000 });
});
