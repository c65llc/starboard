// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Regression for the Firefox ARIA reflection crash in Playwright 1.65.1
// (Mozilla bug 2090055). The native reflected property must remain available
// in the page while role queries work in both Playwright JavaScript worlds.

import { expect, test } from "./test.ts";

const page_ = `<button id="tab">phone</button><div role="tabpanel" aria-labelledby="tab">x</div>`;

test("a name from aria-labelledby is read in both worlds without crashing the page", async ({ page, browserName }) => {
  // Chromium and WebKit never had the crash, so passing there proves nothing.
  test.skip(browserName !== "firefox", "the crash is Firefox-only; this passes trivially elsewhere");
  let crashed = false;
  page.on("crash", () => {
    crashed = true;
  });
  await page.goto("about:blank");
  await page.setContent(page_);
  expect(await page.evaluate(() => "ariaLabelledByElements" in Element.prototype)).toBe(true);
  const panel = page.getByRole("tabpanel", { name: "phone" });
  await expect(panel).toHaveCount(1);
  expect(await panel.evaluateAll((els) => els.map((el) => el.textContent))).toEqual(["x"]);
  await expect(panel).toHaveText("x");
  expect(crashed).toBe(false);
});
