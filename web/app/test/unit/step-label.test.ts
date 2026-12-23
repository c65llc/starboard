// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { EditOp } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { opsLabel, opsMergeKey } from "../../src/screens/step-label.ts";

const set = (key: string): EditOp => ({ op: "set", screen: "home", path: "0", key, value: "x" });

describe("opsLabel", () => {
  it.each<[string, EditOp[]]>([
    ["Change", []],
    ["Insert Region", [{ op: "insertRegion", screen: "home" }]],
    ["New Widget", [{ op: "insertRegion", screen: "home" }, { op: "addWidget", widget: "card" }]],
    ["Change Max Width", [set("maxWidth")]],
    ["Change Layouts Web Wide", [set("layouts.web-wide")]],
    ["Change Properties", [set("title"), set("label")]],
    ["Change", [{ op: "somethingNew" } as unknown as EditOp]],
  ])("is %s", (label, ops) => {
    expect(opsLabel(ops)).toBe(label);
  });
});

describe("opsMergeKey", () => {
  it("is one value's, and none for any other edit", () => {
    expect(opsMergeKey([set("gap")])).toBe(opsMergeKey([set("gap")]));
    expect(opsMergeKey([set("gap")])).not.toBe(opsMergeKey([set("label")]));
    expect(opsMergeKey([set("gap"), set("label")])).toBeUndefined();
    expect(opsMergeKey([{ op: "insertRegion", screen: "home" }])).toBeUndefined();
    expect(opsMergeKey([])).toBeUndefined();
    expect(opsMergeKey([{ op: "set", screen: "home", path: "0", key: "params", valueSource: "{a: 1}" }])).toBeUndefined();
    expect(opsMergeKey([{ op: "set", screen: "home", path: "0", key: "layouts.web", value: [] }])).toBeUndefined();
    expect(opsMergeKey([{ op: "set", screen: "home", path: "0", key: "label", value: null }])).toBeUndefined();
  });
});
