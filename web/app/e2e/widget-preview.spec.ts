// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { EditOp, Theme } from "@c65llc/starboard-core";
import type { E2EHook } from "../src/e2e-hook.ts";
import { expect, test } from "./test.ts";
import { designedProject } from "./fixtures/designed.ts";
import { cspViolations, expectNoAxeViolations, hostFiles, openFiles } from "./helpers.ts";

test("the browser authoring adapter previews unsaved shared properties in base, dark and combined contexts without saving", async ({ page }) => {
  const csp = cspViolations(page);
  await page.goto("./");
  await openFiles(page, designedProject());
  const before = await hostFiles(page);
  const ops: EditOp[] = [{ op: "addWidget", widget: "preview-row", value: {
    id: "preview-row", title: "Preview row", layout: [{ region: "content", kind: "row", style: { surface: "surface" },
      children: [{ region: "label", kind: "text", label: "Unsaved shared label", style: { text: "accent" } }],
    }],
  } }];
  const contexts: Theme[] = [{ modes: {} }, { modes: { appearance: "dark" } }, { modes: { appearance: "dark", density: "compact" } }];
  let previous: string | undefined;
  for (const theme of contexts) {
    const svg = await page.evaluate(({ ops, theme }) =>
      (globalThis as unknown as { __starboardE2E: E2EHook }).__starboardE2E.previewWidget(ops, "preview-row", theme), { ops, theme });
    expect(svg).toContain("Unsaved shared label");
    expect(svg).toContain(theme.modes["appearance"] === "dark" ? "#121212" : "#fcfcfc");
    if (previous !== undefined) expect(svg).not.toBe(previous);
    previous = svg;
    expect(await hostFiles(page)).toEqual(before);
  }
  await expectNoAxeViolations(page);
  expect(csp).toEqual([]);
});
