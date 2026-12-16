// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { E2EHook } from "../src/e2e-hook.ts";
import { travelApp } from "./fixtures/travel-app.ts";
import { hostFiles, openFiles, REGISTRY } from "./helpers.ts";
import { expect, test } from "./test.ts";

test("desktop property edits preview without writing, then save the source and wireframes", async ({ page }) => {
  await page.goto("./");
  await openFiles(page, travelApp(), "travel-app");
  await page.evaluate(() => {
    const hook = (globalThis as unknown as { __starboardE2E: E2EHook }).__starboardE2E;
    hook.desktopWorkspace();
    location.hash = "#/screens/auth.sign-in";
  });

  const navigator = page.getByRole("complementary", { name: "Navigator" });
  const outline = navigator.getByRole("tree");
  await expect(outline).toBeVisible({ timeout: 20_000 });
  await navigator.getByRole("searchbox", { name: "Filter nodes" }).fill("email");
  await outline.getByRole("treeitem", { name: /email/ }).click();
  const label = page.getByRole("textbox", { name: "Label", exact: true });
  await expect(label).toBeVisible();
  const before = await hostFiles(page);
  await label.fill("Work email");
  await expect(label).toBeFocused();

  const save = page.getByRole("button", { name: "Save Changes" });
  await expect(save).toBeEnabled();
  expect((await hostFiles(page))[REGISTRY]).toBe(before[REGISTRY]);
  await page.keyboard.press("Meta+Shift+s");
  await expect(page.getByRole("region", { name: "Source diff" })).toContainText("Work email");
  await label.fill("Work email address");
  await page.keyboard.press("Meta+s");

  const svg = Object.keys(before).find(name => name.endsWith("/auth.sign-in.phone.svg"));
  if (!svg) throw new Error("The travel fixture must contain a generated phone wireframe.");
  await expect.poll(async () => (await hostFiles(page))[REGISTRY]).toContain("Work email address");
  await expect.poll(async () => (await hostFiles(page))[svg]).toContain("Work email address");
  await expect(save).toHaveCount(0);
});
