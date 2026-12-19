// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pickScreen, toScreens } from "./helpers.ts";
import { test, expect } from "./test.ts";

test("read-only changes remain downloadable below a narrow toolbar", async ({ page }, testInfo) => {
  const temporary = mkdtempSync(join(tmpdir(), "starboard-pending-"));
  const folder = join(temporary, "fixture");
  try {
    cpSync(fileURLToPath(new URL("../../../examples/travel-app", import.meta.url)), folder, { recursive: true });
    await page.addInitScript(() => { delete (window as unknown as Record<string, unknown>)["showDirectoryPicker"]; });
    await page.goto("./"); await page.locator('input[type="file"]').setInputFiles(folder);
    await expect(page.getByRole("banner")).toContainText("View only");
    await toScreens(page); await pickScreen(page, "trip.timeline");
    await page.getByRole("tree", { name: /^Layout/ }).getByRole("treeitem", { name: /^add-activity / }).click();
    const label = page.getByRole("form", { name: "Region · add-activity" }).getByLabel("Label", { exact: true });
    await label.fill("Queued narrow edit"); await label.press("Enter");

    const pending = page.getByRole("banner").getByRole("button", { name: /^Not saved to disk/ });
    await expect(pending).toBeVisible();
    for (const width of [900, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await pending.click();
      const panel = page.getByRole("region", { name: "Changes not saved to disk", exact: true });
      const download = panel.getByRole("button", { name: "Download changes", exact: true });
      await expect(download).toBeInViewport({ ratio: 1 });
      await testInfo.attach(`pending-${width}`, { body: await page.screenshot(), contentType: "image/png" });
      if (width === 900) {
        await panel.press("Escape"); await expect(panel).toBeHidden();
      } else {
        await panel.press("Escape"); await expect(panel).toBeHidden();
        await expect(pending).toBeFocused();
        await pending.press("Enter");
        await expect(download).toBeInViewport({ ratio: 1 });
        const started = page.waitForEvent("download"); await download.click();
        expect(await (await started).failure()).toBeNull();
      }
    }
  } finally { rmSync(temporary, { recursive: true, force: true }); }
});
