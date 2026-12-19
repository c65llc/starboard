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


it("preserves Figma comp objects alongside legacy form-factor paths", () => {
  const value = { phone: { figma: "https://www.figma.com/design/ExampleKey/Plans?node-id=1-2", file: "comps/phone.png", version: "123" }, "web-wide": "comps/desktop.png" };
  expect(parseProperty(JSON.stringify(value), "comp")).toEqual({ value });
  for (const source of [
    { figma: "", file: "comps/phone.png" },
    { figma: "example", file: "comps/phone.png", version: 123 },
    { figma: "example", file: "comps/phone.png", token: "forbidden" },
    { figma: "example", file: "../phone.png" },
  ]) expect(parseProperty(JSON.stringify({ phone: source }), "comp")).toHaveProperty("problem");
});

it("preserves Penpot comp metadata, refusing mixed provider objects", () => {
  const value = {phone: {penpot:"https://design.penpot.app/#/workspace?file-id=example", file:"comps/phone.png", version:"123"}, "web-wide":"comps/web.png"};
  expect(parseProperty(JSON.stringify(value),"comp")).toEqual({value});
  const mixed={phone:{...value.phone,figma:"example"}};
  expect(parseProperty(JSON.stringify(mixed),"comp")).toHaveProperty("problem");
});
