// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it, vi } from "vitest";

import { saveWireframeSvg } from "@c65llc/starboard-app/src/screens/save-wireframe-svg.ts";

const text = '<svg xmlns="http://www.w3.org/2000/svg"/>';

describe("SVG filename safety at the save boundary", () => {
  it("refuses trailing line terminators before invoking any save capability", async () => {
    for (const suffix of ["\n", "\r", "\u2028", "\u2029"]) {
      const exportSvg = vi.fn(async () => true);
      await expect(saveWireframeSvg({ kind: "vscode", exportSvg }, {
        filename: `export.svg${suffix}`, text, mimeType: "image/svg+xml",
      })).rejects.toThrow(/filename is invalid/);
      expect(exportSvg).not.toHaveBeenCalled();
    }
  });
});
