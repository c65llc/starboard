// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { EditOp, Model, StarboardCore } from "@c65llc/starboard-core";
import { expect, it, vi } from "vitest";
import { previewWidget } from "../../src/edits/preview-widget.ts";

const ops: EditOp[] = [{ op: "addWidget", value: { id: "draft-widget" } }];
function boundary() {
  return {
    edit: vi.fn(async () => ({ files: { "screens.yaml": "candidate widget" }, diagnostics: [] })),
    lint: vi.fn(async () => ({ diagnostics: [], errors: 0, warnings: 0, passed: true })),
    model: vi.fn(async () => ({} as Model)),
    renderWidget: vi.fn<StarboardCore["renderWidget"]>().mockResolvedValue("<svg>Candidate</svg>"),
  };
}

it("renders the validated candidate with unrelated source and the selected environment intact without changing the original", async () => {
  const core = boundary();
  const files = Object.freeze({ "screens.yaml": "saved widget", "other.yaml": "unrelated" });
  const theme = { modes: { appearance: "dark", density: "compact" } };
  expect(await previewWidget(core, files, ops, "draft-widget", theme)).toBe("<svg>Candidate</svg>");
  expect(files).toEqual({ "screens.yaml": "saved widget", "other.yaml": "unrelated" });
  expect(core.renderWidget).toHaveBeenCalledWith({ "screens.yaml": "candidate widget", "other.yaml": "unrelated" }, "draft-widget", theme);
});

it("preserves a validation cause and never renders a refused candidate", async () => {
  const core = boundary();
  const cause = new Error("widget draft-widget already exists; choose another ID");
  core.edit.mockRejectedValueOnce(cause);
  await expect(previewWidget(core, {}, ops, "draft-widget")).rejects.toBe(cause);
  expect(core.renderWidget).not.toHaveBeenCalled();
});

it("preserves the renderer's original cause for a candidate that cannot be drawn", async () => {
  const core = boundary();
  const cause = new Error("widget draft-widget cannot be drawn; fix its layout");
  core.renderWidget.mockRejectedValueOnce(cause);
  await expect(previewWidget(core, {}, ops, "draft-widget")).rejects.toBe(cause);
});
