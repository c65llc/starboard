// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Review Focus 4: 300 screens and 60 flows stay responsive. Lint and
// model run in the worker; the main thread never holds a task for 100 ms
// or more while the project loads and a screen is opened through the
// screen picker. Long tasks are a Chromium API. Each
// spec runs at the CI runner's speed (e2e/cpu.ts), so a budget met here is
// met there.

import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { canvasProject, OVERFLOW } from "./fixtures/canvas.ts";
import { designedLarge } from "./fixtures/designed.ts";
import { largeProject, SCREENS } from "./fixtures/large-project.ts";
import { runAtRunnerSpeed } from "./cpu.ts";
import { openFiles, openFilesGallery } from "./helpers.ts";
import { EDGE_BATCH, NODE_BATCH } from "../src/map/draw.ts";

test.skip(({ browserName }) => browserName !== "chromium", "PerformanceObserver longtask is Chromium-only");

test("a 300-screen project loads without a long task of 100 ms, and the screen picker opens a screen far down the list", { tag: "@performance" }, async ({ page }) => {
  await page.goto("./");
  await page.waitForFunction(() => "__starboardE2E" in globalThis);
  await runAtRunnerSpeed(page, test.info());
  // The budget is the app's: every main-thread task from opening the
  // project to the screen shown and the filter cleared, at 100 ms, at the
  // runner's speed. Playwright's own work is not the app's: its fill and
  // click, and resolving role locators, run as page tasks of 50 to 130 ms
  // at the runner's speed (#22), and the observer counted them: a 118 ms
  // task failed this test in CI after #27 and #28, while the app's own
  // tasks on load measured the same before those as after. So, as in the
  // map test below, the page is driven from inside (the filter's value and
  // its input event, activate), what is waited for while the observer runs
  // is found by CSS selector, and the roles are checked once it has
  // stopped. Each task's start, from opening the project, and what each
  // long frame ran go into the annotations. The budget is not eased.
  await watchMainThread(page);

  const started = Date.now();
  await openFiles(page, largeProject(), "large");
  await expect(page.locator('a.problems[aria-label^="Lint: "]')).toBeVisible({ timeout: 60_000 });
  const picker = page.locator("button.screen-picker__button");
  await expect(page.locator("section.library .library__row--item").first()).toBeVisible();
  const loadMs = Date.now() - started;

  // Open a screen far down the list, through the picker's filter.
  await activate(picker);
  const filter = page.locator("input.screen-picker__field");
  await expect(filter).toBeVisible();
  const rendered = await page.locator(".screen-picker__option").count();
  await setValue(filter, "screen-299");
  await activate(page.locator(".screen-picker__option", { hasText: /^area9\.screen-299/ }));
  await expect(page.locator("h1")).toHaveText("Screen 299");
  await expect(page.locator('img.canvas__image[alt^="Wireframe of area9.screen-299 "]')).toBeVisible();
  await expect(filter).toHaveCount(0);

  const { longTasks, frames } = await mainThread(page);
  const said = longTasks.map(([at, ms]) => `${ms} ms at +${at} ms`).join(", ");
  test.info().annotations.push({ type: "perf", description: `load ${loadMs} ms; long tasks [${said}]; ${rendered} picker options` });
  if (frames.length > 0) test.info().annotations.push({ type: "long frames", description: frames.join(" | ") });

  // The measured window is over: the budget, then the roles.
  expect(Math.max(0, ...longTasks.map(([, ms]) => ms)), `long tasks: ${said}; long frames: ${frames.join(" | ")}`).toBeLessThan(100);
  await expect(page.getByRole("link", { name: /errors?, \d+ warnings?/ })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Screen 299");
  await expect(page.getByRole("img", { name: /Wireframe of area9\.screen-299/ })).toBeVisible();
  expect(rendered).toBe(SCREENS);
  await expect(page.getByRole("button", { name: /^Screen: area9\.screen-299\b/ })).toBeVisible();
  await expect(page.getByRole("tree", { name: "Library" })).toBeVisible();
});

test("the gallery of a 300-screen project opens, scrolls to the bottom and is left for a screen without a long task of 100 ms, drawing only cards near view", { tag: "@performance" }, async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("./");
  await page.waitForFunction(() => "__starboardE2E" in globalThis);
  await runAtRunnerSpeed(page, test.info());
  // As above: the page is driven from inside, what is waited for while the
  // observer runs is found by CSS selector, and the roles are checked once
  // it has stopped. The window is opening the project onto the gallery, its
  // first cards' thumbnails, then scrolling to the bottom a viewport every
  // two frames, the last card's thumbnail, and then opening that card's
  // screen with every card mounted: leaving the gallery unmounts all 300 in
  // the same task that mounts the screen editor (#29's CI failure, 139 ms).
  await watchMainThread(page);
  await page.evaluate(() => {
    (globalThis as unknown as { __starboardThumbsAsked: number }).__starboardThumbsAsked = 0;
  });
  const started = Date.now();
  await openFilesGallery(page, largeProject(), "large");
  await expect(page.locator('a.problems[aria-label^="Lint: "]')).toBeVisible({ timeout: 60_000 });
  const cards = page.locator("a.gallery-card");
  const thumbs = page.locator("a.gallery-card img");
  await expect(cards).toHaveCount(SCREENS, { timeout: 60_000 });
  // The cards within a viewport of view are asked for, a batch a frame; the
  // rest wait for the scroll. What counts is how many screens the gallery
  // asked core to draw (src/gallery/thumbs.ts), read once it has stopped
  // asking: the same count twice, half a second apart, with the first
  // thumbnail drawn.
  await expect(thumbs.first()).toBeVisible({ timeout: 60_000 });
  const asked = () => page.evaluate(() => (globalThis as unknown as { __starboardThumbsAsked: number }).__starboardThumbsAsked);
  let last = -1;
  await expect
    .poll(async () => {
      const now = await asked();
      const steady = now === last;
      last = now;
      return steady;
    }, { intervals: [500], timeout: 60_000 })
    .toBe(true);
  const before = last;
  const shownMs = Date.now() - started;

  await page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    // The window's view pane scrolls, not the document.
    let pane: Element | null = document.querySelector(".gallery-card");
    while (pane && !(pane.scrollHeight > pane.clientHeight && /(auto|scroll)/.test(getComputedStyle(pane).overflowY))) pane = pane.parentElement;
    const scroller = pane ?? document.documentElement;
    while (scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1) {
      scroller.scrollBy(0, scroller.clientHeight);
      await frame();
      await frame();
    }
  });
  await expect(cards.last().locator("img")).toBeVisible({ timeout: 60_000 });
  const after = await asked();
  // Open the last card's screen, as a click on it does: the editor's list and its wireframe, found by CSS selector.
  const lastId = (await cards.last().getAttribute("data-id")) as string;
  const leftAt = Date.now();
  await activate(cards.last());
  await expect(page.locator("section.library .library__row--item").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(`img.canvas__image[alt^="Wireframe of ${lastId} "]`)).toBeVisible({ timeout: 60_000 });
  const leftMs = Date.now() - leftAt;
  const { longTasks, frames } = await mainThread(page);
  const said = longTasks.map(([at, ms]) => `${ms} ms at +${at} ms`).join(", ");
  test.info().annotations.push({ type: "perf", description: `gallery shown in ${shownMs} ms; ${before} screens asked for before scrolling, ${after} after; screen opened in ${leftMs} ms; long tasks [${said}]` });
  if (frames.length > 0) test.info().annotations.push({ type: "long frames", description: frames.join(" | ") });

  expect(before, "screens asked for before scrolling").toBeGreaterThan(0);
  expect(before, "screens asked for before scrolling").toBeLessThan(SCREENS / 3);
  expect(after, "screens asked for after scrolling").toBeGreaterThan(before);
  expect(Math.max(0, ...longTasks.map(([, ms]) => ms)), `long tasks: ${said}; long frames: ${frames.join(" | ")}`).toBeLessThan(100);
  await expect(page.getByRole("img", { name: new RegExp(`Wireframe of ${lastId.replace(/\./g, "\\.")} `) })).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gallery");
  await expect(page.getByRole("region", { name: "Screens" }).getByRole("link")).toHaveCount(SCREENS);
});

test("switching the wireframe theme on the gallery of a 300-screen project draws every card again without a long task of 100 ms", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("./");
  await page.waitForFunction(() => "__starboardE2E" in globalThis);
  await runAtRunnerSpeed(page, test.info());
  // As above: driven from inside, found by CSS selector, the roles checked after.
  await openFilesGallery(page, designedLarge(), "large");
  await expect(page.locator('a.problems[aria-label^="Lint: "]')).toBeVisible({ timeout: 60_000 });
  const cards = page.locator("a.gallery-card");
  await expect(cards).toHaveCount(SCREENS, { timeout: 60_000 });
  const thumbs = page.locator("a.gallery-card img");
  await expect(thumbs.first()).toBeVisible({ timeout: 60_000 });
  const srcs = () => thumbs.evaluateAll((els) => els.map((e) => e.getAttribute("src") ?? "").join("\n"));
  let last = "";
  await expect
    .poll(async () => {
      const now = await srcs();
      const steady = now === last;
      last = now;
      return steady;
    }, { intervals: [500], timeout: 60_000 })
    .toBe(true);
  const before = last;
  const count = await thumbs.count();

  await page.evaluate(() => {
    (globalThis as unknown as { __starboardRenders: Record<string, number> }).__starboardRenders = {};
  });
  await watchMainThread(page);
  const started = Date.now();
  // Choosing density compact, as the select's own change does.
  await page.locator(".theme-switcher select").nth(1).evaluate((e) => {
    (e as HTMLSelectElement).value = "compact";
    e.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect
    .poll(async () => {
      const now = await srcs();
      return now !== before && (await thumbs.count()) === count && now.split("\n").every((s) => s !== "");
    }, { intervals: [200], timeout: 60_000 })
    .toBe(true);
  last = "";
  await expect
    .poll(async () => {
      const now = await srcs();
      const steady = now === last;
      last = now;
      return steady;
    }, { intervals: [500], timeout: 60_000 })
    .toBe(true);
  const redrawnMs = Date.now() - started;
  const { longTasks, frames } = await mainThread(page);
  const said = longTasks.map(([at, ms]) => `${ms} ms at +${at} ms`).join(", ");
  test.info().annotations.push({ type: "perf", description: `${count} cards drawn again in ${redrawnMs} ms; long tasks [${said}]` });
  if (frames.length > 0) test.info().annotations.push({ type: "long frames", description: frames.join(" | ") });
  expect(Math.max(0, ...longTasks.map(([, ms]) => ms)), `long tasks: ${said}; long frames: ${frames.join(" | ")}`).toBeLessThan(100);
  // Every card has a new thumbnail, and none has new text.
  const renders = await page.evaluate(() => (globalThis as unknown as { __starboardRenders: Record<string, number> }).__starboardRenders);
  expect(renders["card"]).toBe(SCREENS);
  expect(renders["cardText"] ?? 0).toBe(0);
  await expect(page.getByRole("group", { name: "Wireframe theme" }).getByLabel("density", { exact: true })).toHaveValue("compact");
});

/**
 * watchMainThread records, from now, each long task's start (from now) and
 * duration, and what each long animation frame of 50 ms or more was: its
 * scripts, each with the file and position it ran from, then its render and
 * its style and layout (long-animation-frame, Chromium). mainThread reads
 * them. A budget's failure message carries both, as CI keeps no report (#20).
 */
async function watchMainThread(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: [number, number][] = [];
    const frames: string[] = [];
    const start = performance.now();
    const w = globalThis as unknown as { __longTasks: [number, number][]; __longFrames: string[] };
    w.__longTasks = seen;
    w.__longFrames = frames;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) seen.push([Math.round(entry.startTime - start), Math.round(entry.duration)]);
    }).observe({ type: "longtask" });
    interface Script {
      invoker: string;
      sourceFunctionName: string;
      duration: number;
      sourceURL: string;
      sourceCharPosition: number;
    }
    interface Frame extends PerformanceEntry {
      renderStart: number;
      styleAndLayoutStart: number;
      scripts: Script[];
    }
    new PerformanceObserver((list) => {
      for (const f of list.getEntries() as Frame[]) {
        if (f.duration < 50) continue;
        const end = f.startTime + f.duration;
        const scripts = f.scripts.map((sc) => `${sc.invoker}${sc.sourceFunctionName ? ` ${sc.sourceFunctionName}` : ""} ${Math.round(sc.duration)} @${sc.sourceURL.split("/").pop()}:${sc.sourceCharPosition}`);
        const layout = f.styleAndLayoutStart > 0 ? Math.round(end - f.styleAndLayoutStart) : 0;
        const render = f.renderStart > 0 ? Math.round(end - f.renderStart) : 0;
        frames.push(`+${Math.round(f.startTime - start)} ${Math.round(f.duration)} ms: scripts [${scripts.join("; ")}], render ${render}, style and layout ${layout}`);
      }
    }).observe({ type: "long-animation-frame" });
  });
}

/** mainThread is what watchMainThread has recorded so far. */
function mainThread(page: Page): Promise<{ longTasks: [number, number][]; frames: string[] }> {
  return page.evaluate(() => {
    const w = globalThis as unknown as { __longTasks: [number, number][]; __longFrames: string[] };
    return { longTasks: [...w.__longTasks], frames: [...w.__longFrames] };
  });
}

/** setValue types value into an input from inside the page: its value, then the input event a user's typing fires. */
const setValue = (el: Locator, value: string) =>
  el.evaluate((e, v) => {
    (e as HTMLInputElement).value = v;
    e.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);

/** keepAllScreens sets Focus to All before the app loads: a map this crowded would open on one screen's links, and the whole of it is what is measured. */
const keepAllScreens = (page: Page) => page.addInitScript(() => localStorage.setItem("starboard.map.focusLevel", "0"));

/** activate clicks el from inside the page (HTMLElement.click()): the app's handlers run, without Playwright's synthetic mouse input. */
const activate = (el: Locator) => el.evaluate((e) => (e as HTMLElement).click());

test("the app map of a 300-screen project is laid out in the worker, without a long task of 100 ms", { tag: "@performance" }, async ({ page }) => {
  await keepAllScreens(page);
  await page.goto("./");
  await openFiles(page, largeProject(), "large");
  await expect(page.getByRole("link", { name: /errors?, \d+ warnings?/ })).toBeVisible({ timeout: 60_000 });
  await runAtRunnerSpeed(page, test.info());
  // The budget is the app's: every main-thread task from opening the map to
  // the table's last batch, at 100 ms, at the runner's speed, wherever it
  // runs. What is not the app's is Playwright's own work. Its click on the
  // App map link once measured 134 ms in CI (#22), and resolving a role
  // locator (getByRole, which computes the accessible name of every link
  // on a page of some 5,000 elements) ran as page tasks of 50 to 150 ms at
  // the runner's speed, some of which the observer counted. So the page is
  // driven from inside (activate, focus), through the app's own handlers,
  // what is waited for while the observer runs is found by CSS selector,
  // and the roles are checked once it has stopped. The budget is not eased.
  // Each task's start, from opening the map, goes into the annotation so a
  // failure says which it was.
  await watchMainThread(page);
  await page.evaluate(() => {
    const w = globalThis as unknown as { __mapBatch: { nodes: number; edges: number } };
    // The most screens and edges any one commit adds (src/map/draw.ts).
    w.__mapBatch = { nodes: 0, edges: 0 };
    // Each Batch's renders, by kind (src/components/Batch.ts): memoisation that
    // breaks renders every batch drawn so far again each frame, and shows here.
    (globalThis as unknown as { __starboardRenders: Record<string, number> }).__starboardRenders = {};
    new MutationObserver((records) => {
      let nodes = 0;
      let edges = 0;
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (!(n instanceof Element)) continue;
          nodes += (n.matches(".map-node") ? 1 : 0) + n.querySelectorAll(".map-node").length;
          edges += (n.matches("[data-edge]") ? 1 : 0) + n.querySelectorAll("[data-edge]").length;
        }
      }
      w.__mapBatch = { nodes: Math.max(w.__mapBatch.nodes, nodes), edges: Math.max(w.__mapBatch.edges, edges) };
    }).observe(document.body, { childList: true, subtree: true });
  });
  const started = Date.now();
  await activate(page.locator('nav[aria-label="Project"] a', { hasText: "App map" }));
  const nodes = page.locator(".map__canvas a.map-node");
  await expect(nodes).toHaveCount(SCREENS, { timeout: 60_000 });
  const shownMs = Date.now() - started;
  // The edges follow the screens a batch per frame (src/map/draw.ts): wait
  // for every one, so each batch's task is inside the measured window. Each
  // screen has three to:, all to other screens, none of them tabs.
  await expect(page.locator(".map__canvas [data-edge]")).toHaveCount(SCREENS * 3, { timeout: 60_000 });
  const drawnMs = Date.now() - started;
  const mapRenders = await page.evaluate(() => ({ ...(globalThis as unknown as { __starboardRenders: Record<string, number> }).__starboardRenders }));
  // The text alternative's rows are made only when it is opened (MapTable).
  const rows = page.locator(".map-table tbody tr");
  await expect(rows).toHaveCount(0);
  await nodes.first().evaluate((e) => (e as HTMLElement).focus()); // focus selects a screen, as a plain click does
  // The most rows any one commit adds, whatever the machine's speed.
  await page.evaluate(() => {
    const w = globalThis as unknown as { __rowBatch: number };
    w.__rowBatch = 0;
    new MutationObserver((records) => {
      let added = 0;
      for (const r of records) for (const n of r.addedNodes) if (n instanceof HTMLElement) added += n.matches("tr") ? 1 : n.querySelectorAll("tbody tr").length;
      w.__rowBatch = Math.max(w.__rowBatch, added);
    }).observe(document.querySelector(".map-table") as Node, { childList: true, subtree: true });
  });
  // Opening it makes every row, in batches, and says so when they are all there.
  const summary = page.locator(".map-table summary");
  const filled = page.locator('.map-table [role="status"]', { hasText: `${SCREENS * 3} of ${SCREENS * 3} links shown` });
  await activate(summary);
  await expect(rows).toHaveCount(SCREENS * 3, { timeout: 60_000 });
  await expect(filled).toHaveCount(1);
  // Closing drops the rows; opening again fills them in batches again, not in one commit.
  await activate(summary);
  await expect(rows).toHaveCount(0);
  await expect(filled).toHaveCount(0);
  await activate(summary);
  await expect(rows).toHaveCount(SCREENS * 3, { timeout: 60_000 });
  await expect(filled).toHaveCount(1);
  const { longTasks, frames } = await mainThread(page);
  const batch = await page.evaluate(() => (globalThis as unknown as { __mapBatch: { nodes: number; edges: number } }).__mapBatch);
  const said = longTasks.map(([at, ms]) => `${ms} ms at +${at} ms`).join(", ");
  test.info().annotations.push({
    type: "perf",
    description: `map shown in ${shownMs} ms, every edge by ${drawnMs} ms; at most ${batch.nodes} screens and ${batch.edges} edges a commit; long tasks [${said}]`,
  });
  if (frames.length > 0) test.info().annotations.push({ type: "long frames", description: frames.join(" | ") });

  // The measured window is over: what the observers saw, then the roles.
  expect(batch.nodes, "screens added in one commit").toBeLessThanOrEqual(NODE_BATCH);
  expect(batch.edges, "edges added in one commit").toBeLessThanOrEqual(EDGE_BATCH);
  // Drawing the map rendered each screen and each batch of edges once; the table's two openings, each batch of rows once.
  expect(mapRenders, "renders while the map was drawn").toEqual({ node: SCREENS, edges: Math.ceil((SCREENS * 3) / EDGE_BATCH) });
  const renders = await page.evaluate(() => (globalThis as unknown as { __starboardRenders: Record<string, number> }).__starboardRenders);
  expect(renders["rows"], "rows batches rendered").toBe(2 * Math.ceil((SCREENS * 3) / 100));
  expect(await page.evaluate(() => (globalThis as unknown as { __rowBatch: number }).__rowBatch)).toBeLessThanOrEqual(100); // MapTable's TABLE_BATCH
  expect(Math.max(0, ...longTasks.map(([, ms]) => ms)), `long tasks: ${said}; long frames: ${frames.join(" | ")}`).toBeLessThan(100);
  await expect(page.getByRole("group", { name: "App map" }).getByRole("link")).toHaveCount(SCREENS);
  await expect(page.getByRole("status").filter({ hasText: `${SCREENS * 3} of ${SCREENS * 3} links shown` })).toHaveCount(1);
});

test("zooming, panning and focusing the 300-screen map makes no long task of 100 ms", { tag: "@performance" }, async ({ page }) => {
  await keepAllScreens(page);
  await page.goto("./");
  await openFiles(page, largeProject(), "large");
  await expect(page.getByRole("link", { name: /errors?, \d+ warnings?/ })).toBeVisible({ timeout: 60_000 });
  await activate(page.locator('nav[aria-label="Project"] a', { hasText: "App map" }));
  // Every screen and edge drawn first: this measures zoom and pan, not the drawing (the test above).
  await expect(page.locator(".map__canvas a.map-node")).toHaveCount(SCREENS, { timeout: 60_000 });
  await expect(page.locator(".map__canvas [data-edge]")).toHaveCount(SCREENS * 3, { timeout: 60_000 });
  await runAtRunnerSpeed(page, test.info());
  // Counts each message to a worker from now: a layout is asked for with one, and zoom must ask for none.
  await page.evaluate(() => {
    const w = globalThis as unknown as { __posts: number };
    w.__posts = 0;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: Parameters<Worker["postMessage"]>) {
      w.__posts++;
      return post.apply(this, args);
    } as Worker["postMessage"];
  });
  // Driven from inside the page, as above: the keys and the wheel are the
  // app's handlers' own events, each step given two frames to ease and paint.
  await watchMainThread(page);
  const status = await page.evaluate(async () => {
    const frames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 140))));
    const box = document.querySelector(".map__scroll") as HTMLElement;
    const first = document.querySelector<HTMLElement>(".map__canvas a.map-node") as HTMLElement;
    first.focus({ preventScroll: true });
    const key = async (k: string) => {
      (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
      await frames();
    };
    const level = () => (document.querySelector(".map-zoom [role=status]") as HTMLElement).textContent ?? "";
    const seen: string[] = [];
    // The map opens fitted.
    await key("0");
    for (let i = 0; i < 6; i++) {
      await key("-");
      seen.push(level());
    }
    for (let i = 0; i < 6; i++) {
      await key("+");
      seen.push(level());
    }
    await key("f");
    seen.push(level());
    await key("0");
    seen.push(level());
    // Ctrl+wheel, as a trackpad pinch sends it: many small notches, out then in, around the box's middle.
    const r = box.getBoundingClientRect();
    for (const dy of [...Array<number>(12).fill(40), ...Array<number>(12).fill(-40)]) {
      box.dispatchEvent(new WheelEvent("wheel", { deltaY: dy, ctrlKey: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
      await new Promise((res) => requestAnimationFrame(res));
    }
    await frames();
    seen.push(level());
    // Pan across the map by its scroll.
    for (let x = 0; x <= box.scrollWidth - box.clientWidth; x += Math.max(200, (box.scrollWidth - box.clientWidth) / 10)) {
      box.scrollLeft = x;
      box.scrollTop = (x / Math.max(1, box.scrollWidth)) * box.scrollHeight;
      await new Promise((res) => requestAnimationFrame(res));
    }
    await frames();
    return seen;
  });
  // Zoom and pan only: focusing, below, lays out in the worker, so the count of posts is read first.
  const posts = await page.evaluate(() => (globalThis as unknown as { __posts: number }).__posts);

  // Focus: level 1 from the keyboard (as map-focus.spec.ts's chooseLevel: WebKit cannot click a radio reliably), a screen picked, 2 steps, then three linked screens in turn. Each pick is the page's own click, and each wait is for the new centre in the URL and the count, found by CSS selector, as above.
  const centre = () => page.evaluate(() => decodeURIComponent(location.hash).match(/^#\/map\/([^?]+)/)?.[1] ?? "");
  const chooseLevel = async (name: string) => {
    const radio = page.getByRole("radio", { name });
    await radio.focus();
    await page.keyboard.press(" ");
    await expect(radio).toBeChecked();
  };
  const pick = async (id: string, steps: number) => {
    // HTMLElement.click() has detail 0, which is Enter's click and follows the link; a pick is a click with detail 1.
    await page.locator(`.map__canvas a.map-node[data-id="${id}"]`).evaluate((e) => e.dispatchEvent(new MouseEvent("click", { detail: 1, button: 0, bubbles: true, cancelable: true })));
    await expect(page.locator(".map__count")).toHaveText(new RegExp(`: ${steps} steps? from ${id.replace(/\./g, "\\.")}$`), { timeout: 30_000 });
  };
  /** A screen linked to id, either way, among the edges drawn, other than those already used. */
  const linked = (id: string, not: string[]) =>
    page.evaluate(
      ([c, used]) => {
        for (const e of document.querySelectorAll("[data-edge]")) {
          const a = e.getAttribute("data-from") ?? "";
          const b = e.getAttribute("data-to") ?? "";
          const o = a === c ? b : b === c ? a : "";
          if (o !== "" && !used.includes(o)) return o;
        }
        return "";
      },
      [id, not] as [string, string[]],
    );
  await chooseLevel("1 step");
  const first = await page.locator(".map__canvas a.map-node").first().getAttribute("data-id");
  expect(first).toBeTruthy();
  await pick(first as string, 1);
  await chooseLevel("2 steps");
  await expect(page.locator(".map__count")).toHaveText(new RegExp(`: 2 steps from ${(first as string).replace(/\./g, "\\.")}$`), { timeout: 30_000 });
  const visited = [first as string];
  for (let i = 0; i < 3; i++) {
    const from = await centre();
    const next = await linked(from, visited);
    expect(next, `a screen linked to ${from}`).not.toBe("");
    await pick(next, 2);
    visited.push(next);
  }

  const { longTasks, frames } = await mainThread(page);
  const said = longTasks.map(([at, ms]) => `${ms} ms at +${at} ms`).join(", ");
  test.info().annotations.push({ type: "perf", description: `zoom ${status.join(" ")}; focus ${visited.join(" > ")}; long tasks [${said}]` });
  if (frames.length > 0) test.info().annotations.push({ type: "long frames", description: frames.join(" | ") });

  expect(status.slice(0, 6)).toEqual(["80%", "67%", "50%", "33%", "25%", "25%"]);
  expect(status.slice(6, 12)).toEqual(["33%", "50%", "67%", "80%", "100%", "125%"]);
  expect(status[12]).toBe("25%");
  expect(status[13]).toBe("100%");
  expect(posts, "layouts asked for while zooming").toBe(0);
  expect(Math.max(0, ...longTasks.map(([, ms]) => ms)), `long tasks: ${said}; long frames: ${frames.join(" | ")}`).toBeLessThan(100);
});

/** Two dry runs of the 40-row screen's project in the worker, at the runner's speed, with slack (measured: see the annotation). */
const PENDING_MS = 5_000;

/**
 * Two dry runs of the 300-screen project in the worker, each an edit and a lint of the whole
 * project: measured at 2.3 to 2.8 s on a developer Mac whose benchmark is a third of the runner's,
 * and the worker is not throttled to the runner's speed as the page is, so the slack is for that.
 */
const LARGE_PENDING_MS = 15_000;

/**
 * The drag is measured on two projects: the canvas specs' longest screen (40 regions, so 20 steps
 * cross many places), and a screen of the 300-screen project, where every dry run is an edit, and
 * its lint, of the whole large project. The long-task budget is the same for both.
 */
const DRAGS = [
  { name: "the longest example screen's canvas", files: canvasProject, screen: OVERFLOW, pendingMs: PENDING_MS },
  { name: "a screen of the 300-screen project", files: largeProject, screen: "area0.screen-000", pendingMs: LARGE_PENDING_MS },
] as const;

for (const drag of DRAGS) {
  test(`dragging a region down ${drag.name} makes no long task of 100 ms @performance`, async ({ page }) => {
    test.setTimeout(120_000);
    // Tall enough to hold the whole canvas, so the mouse needs no scrolling.
    await page.setViewportSize({ width: 1280, height: 2400 });
    await page.goto("./");
    await page.waitForFunction(() => "__starboardE2E" in globalThis);
    await openFiles(page, drag.files(), "canvas");
    await page.evaluate((s) => {
      location.hash = `#/screens/${s}`;
    }, drag.screen);
    const regions = page.locator(".canvas__region");
    await expect(regions.first()).toBeVisible({ timeout: 60_000 });
    const first = (await regions.first().boundingBox()) as NonNullable<Awaited<ReturnType<Locator["boundingBox"]>>>;
    const last = (await regions.last().boundingBox()) as typeof first;
    await runAtRunnerSpeed(page, test.info());
    // The mouse is Playwright's, 20 steps from the first region to the last; the page's own work in
    // between is what is measured. What is waited for is found by CSS selector, as above.
    await watchMainThread(page);
    await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(first.x + first.width / 2, last.y + last.height / 2, { steps: 20 });
    await expect(page.locator(".canvas__drop")).toHaveCount(1);
    const stopped = Date.now();
    // One dry run is out at a time and only the latest place waits, so after the mouse stops at most two
    // runs remain: bounded by two worker calls, not by the 20 steps.
    await expect(page.locator(".canvas__drop--pending")).toHaveCount(0, { timeout: drag.pendingMs });
    const pendingMs = Date.now() - stopped;
    await page.mouse.up();
    await expect(page.locator(".canvas__drop")).toHaveCount(0);
    await expect(page.locator('.screen-toolbar__history button[aria-label="Undo"]:not([disabled])')).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator(".canvas__stage[aria-busy]")).toHaveCount(0, { timeout: 30_000 });

    const { longTasks, frames } = await mainThread(page);
    const said = longTasks.map(([at, ms]) => `${ms} ms at +${at} ms`).join(", ");
    test.info().annotations.push({ type: "perf", description: `drag on ${drag.name}; last dry run answered ${pendingMs} ms after the mouse stopped; long tasks [${said}]` });
    if (frames.length > 0) test.info().annotations.push({ type: "long frames", description: frames.join(" | ") });
    expect(Math.max(0, ...longTasks.map(([, ms]) => ms)), `long tasks: ${said}; long frames: ${frames.join(" | ")}`).toBeLessThan(100);
    await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  });
}
