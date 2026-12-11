// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
import { describe, it, expect } from "vitest";
import { parseProperty } from "../../src/components/PropertyField.tsx";

describe("outliner shared/platform property values", () => {
  it("keeps explicit maps and arrays typed and clears empty optional fields", () => {
    expect(parseProperty('{"macos":"proposed","android":"shipped"}', "status")).toEqual({ value: { macos: "proposed", android: "shipped" } });
    expect(parseProperty('["empty","editing"]', "strings")).toEqual({ value: ["empty", "editing"] });
    expect(parseProperty("", "strings")).toEqual({ value: null });
    expect(parseProperty("240", "width")).toEqual({ value: 240 });
    expect(parseProperty("1/3", "width")).toEqual({ value: "1/3" });
  });
  it("rejects malformed or wrongly typed data before a source edit is dispatched", () => {
    for (const [text, kind] of [["{", "status"], ['[1]', "strings"], ['{"macos":"wrong"}', "status"], ['{"macos":"file.swift"}', "files"], ["-1", "width"]] as const) {
      expect(parseProperty(text, kind)).toHaveProperty("problem");
    }
  });
});
