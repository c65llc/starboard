// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it, vi } from "vitest";

import { planDraftSave, stageProperty } from "../../src/screens/studio-draft-plan.ts";

const property = { op: "set", screen: "auth.sign-in", path: "layout[0]", key: "label" } as const;

describe("screen studio drafts", () => {
  it("counts repeated edits to one property once and keeps the latest value", () => {
    const first = stageProperty([], { ...property, value: "First" });
    const second = stageProperty(first, { ...property, key: "requires", value: "Staff" });
    const final = stageProperty(second, { ...property, value: "Last" });
    expect(final).toEqual([
      { ...property, key: "requires", value: "Staff" },
      { ...property, value: "Last" },
    ]);
  });

  it("writes the source and changed generated outputs together from the proposed files", async () => {
    const original = { "screens.yaml": "old", "generated/first.svg": "old drawing", "generated/second.svg": "same" };
    const edits = { "screens.yaml": "new" };
    const generate = vi.fn(async () => ({ "generated/first.svg": "new drawing", "generated/second.svg": "same" }));
    const plan = await planDraftSave(original, edits, generate);
    expect(generate).toHaveBeenCalledWith({ ...original, ...edits });
    expect(plan).toEqual({
      writes: { "screens.yaml": "new", "generated/first.svg": "new drawing" },
      expected: { "screens.yaml": "old", "generated/first.svg": "old drawing" },
      generationProblem: null,
    });
  });

  it("keeps the source save possible and reports the original reason if generation fails", async () => {
    const plan = await planDraftSave({ "screens.yaml": "old" }, { "screens.yaml": "new" }, async () => {
      throw new Error("The theme contract cannot be read");
    });
    expect(plan).toEqual({
      writes: { "screens.yaml": "new" },
      expected: { "screens.yaml": "old" },
      generationProblem: "The theme contract cannot be read",
    });
  });
});
