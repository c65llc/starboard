// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The wireframe theme: a project that links a design system draws every
// wireframe (the gallery's thumbnails, the canvas) in its tokens at the
// base modes, and the switcher chooses other modes or Neutral, the drawing
// core makes without a design. The choice is kept per project in the
// viewer's browser. The canvas's outlines hold 3:1 against whichever
// surface core drew. A project without a design shows no switcher and
// draws as it always has.

import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./test.ts";
import { canvasProject, MOVES } from "./fixtures/canvas.ts";
import { contractIn, designedProject, withDesign } from "./fixtures/designed.ts";
import { travelApp } from "./fixtures/travel-app.ts";
import { expectNoAxeViolations, hostFiles, openFiles, openFilesGallery, putFile, toScreens } from "./helpers.ts";
import type { Files } from "./helpers.ts";

const switcher = (page: Page) => page.getByRole("group", { name: "Wireframe theme" });
const axis = (page: Page, name: string) => switcher(page).getByLabel(name, { exact: true });
const neutral = (page: Page) => switcher(page).getByRole("checkbox", { name: "Neutral" });
const announced = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const canvasImage = (page: Page, id: string) => page.locator(`img.canvas__image[alt^="Wireframe of ${id} "]`);
const thumbs = (page: Page) => page.locator("a.gallery-card img");

const PREFIX = "data:image/svg+xml,";
const svgOf = (src: string | null) => decodeURIComponent((src ?? "").slice(PREFIX.length));
/** frameFill is the colour the wireframe's frame is filled with. */
const frameFill = (src: string | null) => /<rect class="card"[^>]*\sfill="(#[0-9a-fA-F]{6,8})"/.exec(svgOf(src))?.[1]?.toLowerCase();

const LIGHT = "#fcfcfc";
const DARK = "#121212";
const TIMELINE = "trip.timeline";

async function openScreen(page: Page, files: Files, id: string): Promise<void> {
  await page.goto("./");
  await openFiles(page, files, "designed");
  await page.evaluate((s) => {
    location.hash = `#/screens/${s}`;
  }, id);
  await expect(canvasImage(page, id)).toBeVisible();
}

/** srcs are every drawn thumbnail's source, in card order. */
const srcs = (page: Page) => thumbs(page).evaluateAll((els) => els.map((e) => e.getAttribute("src") ?? ""));

/** settled waits until the cards show a drawing and the sources stop moving, then returns them. */
async function settled(page: Page): Promise<string[]> {
  let last = "";
  await expect
    .poll(async () => {
      const now = (await srcs(page)).join("\n");
      const steady = now === last && now !== "";
      last = now;
      return steady;
    }, { intervals: [300], timeout: 30_000 })
    .toBe(true);
  return srcs(page);
}

test("no design, no switcher: the thumbnails are drawn as ever, in the neutral white", async ({ page }) => {
  await page.goto("./");
  await openFilesGallery(page, travelApp(), "travel-app");
  await expect(thumbs(page).first()).toBeVisible({ timeout: 30_000 });
  await expect(switcher(page)).toHaveCount(0);
  const all = await settled(page);
  expect(all.length).toBeGreaterThan(0);
  for (const src of all) expect(frameFill(src)).toBe("#ffffff");
  await toScreens(page);
  await expect(page.locator("img.canvas__image").first()).toBeVisible();
  await expect(switcher(page)).toHaveCount(0);
  // And byte for byte the drawing of the same project with a design linked
  // and Neutral chosen: neither passes core a theme at all.
  await openFilesGallery(page, withDesign(travelApp()), "travel-app-designed");
  await expect(switcher(page)).toBeVisible();
  await neutral(page).check();
  await expect.poll(async () => (await srcs(page)).join("\n")).toBe(all.join("\n"));
});

test("themed by default: the canvas is drawn at the base modes, and the switcher says which", async ({ page }) => {
  await openScreen(page, designedProject(), TIMELINE);
  await expect(switcher(page)).toBeVisible();
  await expect(axis(page, "appearance")).toHaveValue("light");
  await expect(axis(page, "density")).toHaveValue("standard");
  await expect(neutral(page)).not.toBeChecked();
  await expect(axis(page, "appearance").locator("option")).toHaveText(["light", "dark"]);
  await expect(axis(page, "density").locator("option")).toHaveText(["compact", "standard", "relaxed"]);
  expect(frameFill(await canvasImage(page, TIMELINE).getAttribute("src"))).toBe(LIGHT);
});

test("switch to dark: the canvas and every thumbnail redraw, and it is announced", async ({ page }) => {
  await page.goto("./");
  await openFilesGallery(page, designedProject(), "designed");
  await expect(switcher(page)).toBeVisible();
  const before = await settled(page);
  for (const src of before) expect(frameFill(src)).toBe(LIGHT);

  await axis(page, "appearance").selectOption("dark");
  await expect(announced(page, "Wireframe theme: dark, standard")).toBeVisible();
  // The gallery's one live region says it; the switcher has none of its own.
  await expect(page.locator(".gallery > [role=status]")).toHaveText("Wireframe theme: dark, standard");
  await expect(switcher(page).getByRole("status")).toHaveCount(0);
  await expect.poll(async () => (await srcs(page)).every((s) => frameFill(s) === DARK)).toBe(true);
  const after = await settled(page);
  expect(after).toHaveLength(before.length);
  after.forEach((src, i) => expect(src).not.toBe(before[i]));

  await axis(page, "density").selectOption("compact");
  await expect(announced(page, "Wireframe theme: dark, compact")).toBeVisible();
  await page.evaluate(() => {
    location.hash = `#/screens/trip.timeline`;
  });
  await expect(canvasImage(page, TIMELINE)).toBeVisible();
  await expect.poll(async () => frameFill(await canvasImage(page, TIMELINE).getAttribute("src"))).toBe(DARK);
  // The switcher is the toolbar's here, still saying dark, compact.
  await expect(axis(page, "appearance")).toHaveValue("dark");
  await expect(axis(page, "density")).toHaveValue("compact");
});

test("neutral: the canvas is exactly the drawing of the project without a design", async ({ page }) => {
  await page.goto("./");
  const plain = canvasProject();
  await openFiles(page, plain, "plain");
  await page.evaluate((s) => {
    location.hash = `#/screens/${s}`;
  }, TIMELINE);
  await expect(canvasImage(page, TIMELINE)).toBeVisible();
  const unthemed = await canvasImage(page, TIMELINE).getAttribute("src");
  expect(frameFill(unthemed)).toBe("#ffffff");

  await openScreen(page, withDesign(plain), TIMELINE);
  expect(await canvasImage(page, TIMELINE).getAttribute("src")).not.toBe(unthemed);
  await neutral(page).check();
  await expect(announced(page, "Wireframe theme: neutral")).toBeVisible();
  // Said in the toolbar's status line, the view's one live region: the switcher has none of its own.
  await expect(page.locator(".screen-toolbar__status")).toHaveText("Wireframe theme: neutral");
  await expect(switcher(page).getByRole("status")).toHaveCount(0);
  await expect.poll(() => canvasImage(page, TIMELINE).getAttribute("src")).toBe(unthemed);
  // The axes keep their choice behind it.
  await neutral(page).uncheck();
  await expect(announced(page, "Wireframe theme: light, standard")).toBeVisible();
  await expect.poll(async () => frameFill(await canvasImage(page, TIMELINE).getAttribute("src"))).toBe(LIGHT);
});

/** The WCAG contrast ratio of two #rrggbb colours or computed rgb() ones. */
function contrast(a: string, b: string): number {
  const rgb = (c: string) => {
    if (c.startsWith("#")) return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    return (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  };
  const lum = (c: string) => {
    const [r = 0, g = 0, bl = 0] = rgb(c).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const canvas = (page: Page) => page.getByRole("listbox", { name: /^Regions of / });
const option = (page: Page, name: RegExp) => canvas(page).getByRole("option", { name });
/**
 * rings are the two tones of an indicator: the outline, and the ring right
 * outside it, which is the shadow's colour or, for focus, the ::after's outline.
 */
const rings = (el: Locator, outerFrom: "shadow" | "after") =>
  el.evaluate((n, from) => {
    const cs = getComputedStyle(n);
    const outer = from === "after" ? getComputedStyle(n, "::after").outlineColor : (/rgba?\([^)]*\)/.exec(cs.boxShadow)?.[0] ?? "");
    return { inner: cs.outlineColor, outer, offset: cs.outlineOffset, style: cs.outlineStyle, width: cs.outlineWidth };
  }, outerFrom);

/** expectTwoTone asserts the indicator has both rings, in different inks, and that one of them holds 3:1 on the surface. */
async function expectTwoTone(el: Locator, surface: string, what: string, outerFrom: "shadow" | "after" = "shadow") {
  const r = await rings(el, outerFrom);
  expect(r.outer, `${what}: an outer ring`).not.toBe("");
  expect(r.outer, `${what}: in the other ink`).not.toBe(r.inner);
  expect(Math.max(contrast(r.inner, surface), contrast(r.outer, surface)), what).toBeGreaterThanOrEqual(3);
  // The inner ring is the set made for this surface, so it holds on its own on these two.
  expect(contrast(r.inner, surface), `${what}: inner`).toBeGreaterThanOrEqual(3);
  return r;
}

for (const mode of ["light", "dark"] as const) {
  test(`canvas outlines and the drop indicator hold 3:1 against the ${mode} surface`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await openScreen(page, designedProject(), TIMELINE);
    if (mode === "dark") await axis(page, "appearance").selectOption("dark");
    await expect.poll(async () => frameFill(await canvasImage(page, TIMELINE).getAttribute("src"))).toBe(mode === "dark" ? DARK : LIGHT);
    const surface = frameFill(await canvasImage(page, TIMELINE).getAttribute("src")) ?? "";
    await expect(page.locator(".canvas__stage")).toHaveAttribute("data-surface", mode === "dark" ? "dark" : "light");
    // The stage itself is the drawing's surface, not a forced white.
    expect(await page.locator(".canvas__stage").evaluate((n) => getComputedStyle(n).backgroundColor)).not.toBe("rgb(255, 255, 255)");

    const target = option(page, /^add-activity /);
    await target.hover();
    await expectTwoTone(target, surface, "hover");
    await target.click();
    await page.mouse.move(0, 0);
    const selected = await expectTwoTone(target, surface, "selected");
    // A focused region that is not the selected one, so it is the focus ink that is read.
    const app = option(page, /^app-bar /);
    await app.focus();
    // Away and back by keys, so the focus is a keyboard one and :focus-visible matches, without selecting it.
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    const other = canvas(page).locator(":focus");
    await expect(other).toHaveAttribute("aria-selected", "false");
    const focused = await expectTwoTone(other, surface, "focused", "after");
    // The states differ by geometry, not by ink alone (ruling O): the selected
    // outline is on the edge and the focus outline is set off it, leaving a gap.
    expect(selected.offset).toBe("0px");
    expect(focused.offset).toBe("2px");
    expect(focused.offset, "selected and focused differ in offset").not.toBe(selected.offset);
    expect(focused.width).toBe("2px");

    // Both at once: the selected pair stays on the edge, the focus ring sits outside it with a gap.
    await other.click();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(other).toHaveAttribute("aria-selected", "true");
    const both = await other.evaluate((n) => {
      const outline = getComputedStyle(n);
      const before = getComputedStyle(n, "::before");
      const after = getComputedStyle(n, "::after");
      return { offset: outline.outlineOffset, ring: before.outlineColor, ringStyle: before.outlineStyle, halo: after.outlineColor, haloInset: after.top, ringInset: before.top };
    });
    expect(both.offset).toBe("0px");
    expect(both.ringStyle, "the focus ring is drawn").toBe("solid");
    expect(both.ringInset, "outside the selected pair, with a gap").toBe("-6px");
    expect(both.haloInset).toBe("-8px");
    expect(contrast(both.ring, surface), "focus ring when selected").toBeGreaterThanOrEqual(3);
    expect(both.halo).not.toBe(both.ring);

    // A drop indicator, in the keyboard move mode of the screen made for it.
    await page.evaluate((s) => {
      location.hash = `#/screens/${s}`;
    }, MOVES);
    await expect(canvasImage(page, MOVES)).toBeVisible();
    await option(page, /^outro /).click();
    await page.keyboard.press("m");
    await page.keyboard.press("ArrowDown");
    const drop = page.locator(".canvas__drop");
    await expect(drop).toHaveCount(1);
    const edge = await drop.evaluate((n) => {
      const cs = getComputedStyle(n);
      return { inner: cs.borderTopColor, outer: /rgba?\([^)]*\)/.exec(cs.boxShadow)?.[0] ?? "" };
    });
    expect(edge.outer, "drop: an outer ring").not.toBe("");
    expect(edge.outer, "drop: in the other ink").not.toBe(edge.inner);
    expect(contrast(edge.inner, surface), "drop").toBeGreaterThanOrEqual(3);
  });
}

test("a changed contract redraws the canvas, and each thumbnail once", async ({ page }) => {
  await page.goto("./");
  const files = designedProject();
  await openFilesGallery(page, files, "designed");
  await expect(thumbs(page).first()).toBeVisible({ timeout: 30_000 });
  const before = await settled(page);
  await page.evaluate(() => {
    (globalThis as unknown as { __starboardThumbsAsked: number }).__starboardThumbsAsked = 0;
  });
  const path = contractIn();
  const text = (await hostFiles(page))[path] ?? "";
  // A new light surface.
  const changed = text.replace(/("surface": \{[^}]*?"value": \{[^}]*?"components": \[\s*)0\.99/s, "$10.9");
  expect(changed).not.toBe(text);
  await putFile(page, path, changed);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(async () => (await srcs(page)).every((s) => frameFill(s) !== LIGHT)).toBe(true);
  const after = await settled(page);
  after.forEach((src, i) => expect(src).not.toBe(before[i]));
  expect(await page.evaluate(() => (globalThis as unknown as { __starboardThumbsAsked: number }).__starboardThumbsAsked)).toBe(after.length);

  await page.evaluate((s) => {
    location.hash = `#/screens/${s}`;
  }, TIMELINE);
  await expect(canvasImage(page, TIMELINE)).toBeVisible();
  expect(frameFill(await canvasImage(page, TIMELINE).getAttribute("src"))).not.toBe(LIGHT);
});

test("a changed contract redraws a canvas that stays open", async ({ page }) => {
  await openScreen(page, designedProject(), TIMELINE);
  const path = contractIn();
  const text = (await hostFiles(page))[path] ?? "";
  expect(frameFill(await canvasImage(page, TIMELINE).getAttribute("src"))).toBe(LIGHT);
  const changed = text.replace(/("surface": \{[^}]*?"value": \{[^}]*?"components": \[\s*)0\.99/s, "$10.9");
  expect(changed).not.toBe(text);
  await putFile(page, path, changed);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  // No navigation: the very canvas that was open is drawn again, on the new surface.
  await expect.poll(async () => frameFill(await canvasImage(page, TIMELINE).getAttribute("src"))).not.toBe(LIGHT);
  await expect(page.locator(".canvas__stage")).toHaveAttribute("data-surface", "light");
});

test("the choice is kept for the project's design, and for no other", async ({ page }) => {
  await openScreen(page, designedProject(), TIMELINE);
  await axis(page, "appearance").selectOption("dark");
  await axis(page, "density").selectOption("relaxed");
  await expect(announced(page, "Wireframe theme: dark, relaxed")).toBeVisible();

  await page.goto("./");
  await openFiles(page, designedProject(), "designed");
  await expect(axis(page, "appearance")).toHaveValue("dark");
  await expect(axis(page, "density")).toHaveValue("relaxed");
  await page.evaluate((s) => {
    location.hash = `#/screens/${s}`;
  }, TIMELINE);
  await expect.poll(async () => frameFill(await canvasImage(page, TIMELINE).getAttribute("src"))).toBe(DARK);

  // Another design system's folder is another project: its own base.
  await openFiles(page, designedProject("other"), "designed");
  await expect(axis(page, "appearance")).toHaveValue("light");
  await expect(axis(page, "density")).toHaveValue("standard");
  // And a value the contract no longer has falls back to its base, the rest kept.
  await page.evaluate(() => localStorage.setItem("starboard.wireframeTheme:other", JSON.stringify({ neutral: false, modes: { appearance: "sepia", density: "compact" } })));
  await openFiles(page, designedProject("other"), "designed");
  await expect(axis(page, "appearance")).toHaveValue("light");
  await expect(axis(page, "density")).toHaveValue("compact");
});

test("a browser that refuses storage still themes, at the base", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get: () => { throw new Error("blocked"); } });
  });
  await openScreen(page, designedProject(), TIMELINE);
  await axis(page, "appearance").selectOption("dark");
  await expect.poll(async () => frameFill(await canvasImage(page, TIMELINE).getAttribute("src"))).toBe(DARK);
});

for (const scheme of ["light", "dark"] as const) {
  test(`axe finds nothing with the switcher shown, on the gallery and the canvas, in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("./");
    await openFilesGallery(page, designedProject(), "designed");
    await expect(switcher(page)).toBeVisible();
    await expect(thumbs(page).first()).toBeVisible({ timeout: 30_000 });
    await expectNoAxeViolations(page);
    await axis(page, "appearance").selectOption("dark");
    await expectNoAxeViolations(page);
    await toScreens(page);
    await expect(switcher(page)).toBeVisible();
    await expectNoAxeViolations(page);
  });
}

test("the flow walkthrough follows the wireframe theme, and its badge number holds 4.5:1 on the accent", async ({ page }) => {
  const walkImage = page.getByRole("region", { name: "Current step" }).getByRole("img", { name: /^Wireframe of / });
  const goWalk = () =>
    page.evaluate(() => {
      location.hash = "#/flows/add-activity/walk";
    });
  await page.goto("./");
  await openFilesGallery(page, withDesign(travelApp()), "travel-app-designed");
  await expect(switcher(page)).toBeVisible();

  for (const [mode, surface] of [["light", LIGHT], ["dark", DARK]] as const) {
    await page.evaluate(() => {
      location.hash = "#/gallery";
    });
    await axis(page, "appearance").selectOption(mode);
    await goWalk();
    await expect.poll(async () => frameFill(await walkImage.getAttribute("src"))).toBe(surface);
    const svg = svgOf(await walkImage.getAttribute("src"));
    const badge = /<circle class="badge"[^>]*\sfill="(#[0-9a-fA-F]{6})"/.exec(svg)?.[1];
    const number = /<text class="badge"[^>]*\sfill="(#[0-9a-fA-F]{6})"/.exec(svg)?.[1];
    expect(badge, `${mode}: a badge`).toBeDefined();
    expect(number, `${mode}: a badge number`).toBeDefined();
    expect(contrast(number ?? "", badge ?? ""), `${mode}: badge number on the accent`).toBeGreaterThanOrEqual(4.5);
  }

  // Neutral is the walkthrough of the project without a design.
  await page.evaluate(() => {
    location.hash = "#/gallery";
  });
  await neutral(page).check();
  await goWalk();
  await expect.poll(async () => frameFill(await walkImage.getAttribute("src"))).toBe("#ffffff");
});
