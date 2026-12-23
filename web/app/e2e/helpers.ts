// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What the e2e specs share: axe, the CSP report collector, opening the
// example, and the app's e2e hook (src/e2e-hook.ts), which exists only
// when navigator.webdriver is true, as under Playwright.

import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

export type Files = Record<string, string>;

export const REGISTRY = "docs/flows/screens.yaml";

interface Hook {
  open(files: Files, name: string): Promise<void>;
  files(): Promise<Files | null>;
  format(files: Files): Promise<Record<string, string>>;
  put(path: string, text: string): Promise<void>;
}

/** The pages axe is looking at. It adds a style to a page that has a stylesheet in a shadow root, which the policy reports. */
const underAxe = new WeakSet<Page>();

/** cspViolations collects the page's Content-Security-Policy reports, but for those of axe's own style. */
export function cspViolations(page: Page): string[] {
  const seen: string[] = [];
  page.on("console", (msg) => {
    if (underAxe.has(page)) return;
    if (/Content[- ]Security[- ]Policy|Refused to/i.test(msg.text())) seen.push(msg.text());
  });
  return seen;
}

/**
 * settleAnimations waits for every finite CSS transition/animation to finish.
 * axe's color-contrast rule samples computed colours, which are wrong
 * mid-transition (e.g. a theme-switched button whose background is still
 * fading while its text colour has already flipped). Infinite animations are
 * skipped so the wait cannot hang.
 */
async function settleAnimations(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
}

export async function expectNoAxeViolations(page: Page): Promise<void> {
  await settleAnimations(page);
  underAxe.add(page);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  await page.evaluate(() => 0); // the reports so far have arrived
  underAxe.delete(page);
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} (${n.failureSummary ?? ""})`).join(", ")}`),
  ).toEqual([]);
}

/** openExample opens travel-app from the Open screen and waits for its lint. */
export async function openExample(page: Page): Promise<void> {
  await openExampleGallery(page);
  await toScreens(page);
}

/** openExampleGallery opens travel-app from the Open screen and waits for its lint, on the gallery an open lands on. */
export async function openExampleGallery(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { name: "Open Example Project" }).click();
  await expect(page.getByRole("link", { name: /0 errors, 0 warnings/ })).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/#\/gallery$/);
}

/**
 * toScreens goes from the gallery, where an open lands, to the screen
 * editor: the specs that predate the gallery start there.
 */
export async function toScreens(page: Page): Promise<void> {
  await page.evaluate(() => {
    location.hash = "#/screens";
  });
  await expect(page).toHaveURL(/#\/screens$/);
}

async function waitForHook(page: Page): Promise<void> {
  await page.waitForFunction(() => "__starboardE2E" in globalThis);
}

/** openFiles opens files in a memory host through the e2e hook, then goes to the screen editor. */
export async function openFiles(page: Page, files: Files, name = "fixture"): Promise<void> {
  await openFilesGallery(page, files, name);
  await toScreens(page);
}

/** openFilesGallery opens files in a memory host through the e2e hook, staying on the gallery an open lands on. */
export async function openFilesGallery(page: Page, files: Files, name = "fixture"): Promise<void> {
  await waitForHook(page);
  await page.evaluate(
    ([f, n]) => (globalThis as unknown as { __starboardE2E: Hook }).__starboardE2E.open(f, n),
    [files, name] as const,
  );
  await expect(page).toHaveURL(/#\/gallery$/);
}

/** hostFiles is the open memory host's files as they are now. */
export async function hostFiles(page: Page): Promise<Files> {
  await waitForHook(page);
  const files = await page.evaluate(() => (globalThis as unknown as { __starboardE2E: Hook }).__starboardE2E.files());
  if (!files) throw new Error("no memory host is open");
  return files;
}

/** coreFormat is core.format of files, run by the app's own core. */
export async function coreFormat(page: Page, files: Files): Promise<Record<string, string>> {
  await waitForHook(page);
  return page.evaluate((f) => (globalThis as unknown as { __starboardE2E: Hook }).__starboardE2E.format(f), files);
}

/** putFile changes a file of the open memory host underneath the app, as an editor or an agent would. */
export async function putFile(page: Page, path: string, text: string): Promise<void> {
  await waitForHook(page);
  await page.evaluate(
    ([p, t]) => (globalThis as unknown as { __starboardE2E: Hook }).__starboardE2E.put(p, t),
    [path, text] as const,
  );
}

/** changedPaths lists the paths whose text differs between before and after, or that only one holds. */
export function changedPaths(before: Files, after: Files): string[] {
  const all = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...all].filter((p) => before[p] !== after[p]).sort();
}

/**
 * focusAll makes the app map's saved Focus level All (0) for the pages this
 * context opens from now on, as if chosen in an earlier visit: a spec that
 * means the whole map after a selection says so, rather than meeting the
 * default of 1 step.
 */
export async function focusAll(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("starboard.map.focusLevel", "0");
    } catch {
      // A browser that refuses storage shows the default; the spec's assertions then say so.
    }
  });
}

/** screenPicker is the screen editor's screen picker button, named for the screen showing. */
export const screenPicker = (page: Page) => page.getByRole("button", { name: /^Screen: / });

/** pickerOption is the screen picker's option for screen id (the picker must be open). */
export const pickerOption = (page: Page, id: string) =>
  page.getByRole("listbox", { name: "Screens" }).getByRole("option", { name: new RegExp(`^${id.replace(/\./g, "\\.")}\\b`) });

/** openScreenPicker opens the screen picker from its button. */
export async function openScreenPicker(page: Page): Promise<void> {
  await screenPicker(page).click();
  await expect(page.getByRole("combobox", { name: "Go to screen" })).toBeFocused();
}

/** pickScreen goes to screen id through the screen picker, as a person would. */
export async function pickScreen(page: Page, id: string): Promise<void> {
  await openScreenPicker(page);
  await pickerOption(page, id).click();
  await expect(page).toHaveURL(new RegExp(`#/screens/${id.replace(/\./g, "\\.")}$`));
  // Navigation restores focus after the route changes; the next gesture waits for it (#153).
  await expect(screenPicker(page)).toBeFocused();
}

/** expectScreenListed opens the screen picker, finds screen id in it, and closes it again. */
export async function expectScreenListed(page: Page, id: string, timeout = 5_000): Promise<void> {
  await expect(screenPicker(page)).toBeVisible({ timeout });
  await openScreenPicker(page);
  await expect(pickerOption(page, id)).toBeVisible({ timeout });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("combobox", { name: "Go to screen" })).toBeHidden();
}
