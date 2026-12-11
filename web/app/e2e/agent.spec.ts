// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The agent chat panel on the example project, against a stand-in for the
// provider's API (page.route): set up, chat, see the proposed change as a
// diff, apply it, undo it. The page reaches the provider under the CSP.

import type { Page, Route } from "@playwright/test";

import { expect, test } from "./test.ts";
import { cspViolations, expectNoAxeViolations, hostFiles, openExampleGallery, REGISTRY } from "./helpers.ts";

/** fakeAnthropic answers /v1/messages with turns in order, keeping each request's body and headers. */
async function fakeAnthropic(page: Page, turns: unknown[]): Promise<{ bodies: Record<string, unknown>[]; keys: string[] }> {
  const bodies: Record<string, unknown>[] = [];
  const keys: string[] = [];
  await page.route("https://api.anthropic.com/v1/messages", async (route: Route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors() });
      return;
    }
    bodies.push(req.postDataJSON() as Record<string, unknown>);
    keys.push((await req.allHeaders())["x-api-key"] ?? "");
    await route.fulfill({ status: 200, headers: { ...cors(), "content-type": "application/json" }, body: JSON.stringify(turns.shift()) });
  });
  return { bodies, keys };
}

function cors(): Record<string, string> {
  return { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST" };
}

test("the agent proposes a screen, the user applies it, and undo takes it back", async ({ page }) => {
  const csp = cspViolations(page);
  const api = await fakeAnthropic(page, [
    {
      content: [
        { type: "text", text: "Adding a notes screen." },
        {
          type: "tool_use",
          id: "u1",
          name: "starboard_screen_set",
          input: { id: "trip.notes", fields: { title: "Notes", area: "trip", purpose: "Shared notes for the trip.", presentation: "push", status: "proposed" } },
        },
      ],
      stop_reason: "tool_use",
    },
    { content: [{ type: "text", text: "Added trip.notes." }], stop_reason: "end_turn" },
  ]);
  await openExampleGallery(page);
  const before = (await hostFiles(page))[REGISTRY] ?? "";

  await page.getByRole("button", { name: "Agent" }).click();
  const panel = page.getByRole("complementary", { name: "Agent" });
  await expect(panel.getByRole("heading", { name: "Agent settings" })).toBeVisible();
  await expectNoAxeViolations(page);
  await panel.getByLabel("API key").fill("test-key");
  await panel.getByRole("button", { name: "Save" }).click();

  await panel.getByLabel("Message the agent").fill("Add a notes screen to the trip area");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByRole("log")).toContainText("Added trip.notes.");
  await expect(panel.getByRole("heading", { name: "Proposed changes (1 file)" })).toBeVisible();
  expect((await hostFiles(page))[REGISTRY]).toBe(before);
  await panel.getByText(REGISTRY, { exact: true }).click();
  await expect(panel.locator(".agent-diff__line--add").filter({ hasText: "trip.notes:" })).toBeVisible();
  await expectNoAxeViolations(page);

  await panel.getByRole("button", { name: "Apply" }).click();
  await expect(panel.getByText("Changes applied.")).toBeVisible();
  expect((await hostFiles(page))[REGISTRY]).toContain("trip.notes:");

  await panel.getByRole("button", { name: "Undo" }).click();
  await expect(panel.getByRole("log")).toContainText("Undid the agent's last applied changes.");
  expect((await hostFiles(page))[REGISTRY]).toBe(before);

  expect(api.keys).toEqual(["test-key", "test-key"]);
  const system = String(api.bodies[0]?.["system"]);
  expect(system).toContain("travel-app");
  expect(system).toContain("untrusted-data");
  expect(csp).toEqual([]);
});

for (const scheme of ["light", "dark"] as const) {
  test(`a deleted line in the agent's diff reads in the label colour with a red edge, and axe finds nothing, in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await fakeAnthropic(page, [
      {
        content: [{ type: "tool_use", id: "u1", name: "starboard_screen_set", input: { id: "trip.timeline", fields: { title: "Trip timeline" } } }],
        stop_reason: "tool_use",
      },
      { content: [{ type: "text", text: "Renamed it." }], stop_reason: "end_turn" },
    ]);
    await openExampleGallery(page);
    await page.getByRole("button", { name: "Agent" }).click();
    const panel = page.getByRole("complementary", { name: "Agent" });
    await panel.getByLabel("API key").fill("test-key");
    await panel.getByRole("button", { name: "Save" }).click();
    await panel.getByLabel("Message the agent").fill("Rename the timeline");
    await panel.getByRole("button", { name: "Send" }).click();
    await expect(panel.getByRole("log")).toContainText("Renamed it.");
    await panel.getByText(REGISTRY, { exact: true }).click();
    const del = panel.locator(".agent-diff__line--del").first();
    await expect(del).toContainText("title: Timeline");
    const [colour, primary, edge] = await del.evaluate((n) => {
      const s = getComputedStyle(n);
      const probe = document.createElement("span");
      probe.style.color = "var(--label-primary)";
      n.append(probe);
      const p = getComputedStyle(probe).color;
      probe.remove();
      return [s.color, p, s.boxShadow];
    });
    expect(colour).toBe(primary);
    expect(edge).toContain("inset");
    await expectNoAxeViolations(page);
  });
}
