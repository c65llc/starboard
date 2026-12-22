// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A Gantry project beside the screens: the Inspector names the rulings that
// cite the open screen, and each opens in Gantry on the same demo.

import { travelApp } from "./fixtures/travel-app.ts";
import { expectNoAxeViolations } from "./helpers.ts";
import { expect, test } from "./test.ts";

const RULING = `---
id: tab-bar
noun: Tab bar
status: ruled
decided: 2026-12-01
owner: design
---

The tabs of @screen:trip.timeline stay at the bottom.
`;

test("the Inspector links the rulings that cite a screen", async ({ page }) => {
  const files = { ...travelApp(), "gantry.yaml": "version: 1\ncontent: docs/design\n", "docs/design/rulings/tab-bar.md": RULING };
  await page.route("https://uijig.com/demos/**", (route) => route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ name: "calendar", files }) }));
  await page.goto("./?demo=calendar#/screens/trip.timeline");
  const refs = page.getByRole("region", { name: "References" });
  await expect(refs.getByRole("heading", { name: "Rulings that cite it" })).toBeVisible({ timeout: 30_000 });
  await expect(refs.getByRole("link", { name: /Tab bar/ })).toHaveAttribute("href", "https://gantry.uijig.com/app/?demo=calendar#/ruling/tab-bar");
  await expectNoAxeViolations(page);
});
