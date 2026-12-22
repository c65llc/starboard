// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";
import type { Model, Region } from "@c65llc/starboard-core";

import { brokenBy, rulingsLeft, usesOf } from "../../src/screens/screen-uses.ts";

const region = (part: Partial<Region>) => ({ to: "", items: [], children: [], item: null, set: {}, ...part }) as unknown as Region;
const model = {
  screens: [
    { id: "a.home", edges: [{ to: "a.home" }, { to: "a.detail" }] },
    { id: "a.detail", edges: [{ to: "a.home" }] },
    { id: "a.lone", edges: [] },
  ],
  widgets: [
    { id: "row", layout: [region({ children: [region({ item: region({ to: "a.home" }) })] })] },
    { id: "tabs", layout: [region({ items: [{ to: "a.home" }] as unknown as Region["items"] })] },
    { id: "swipe", layout: [region({ on: [{ trigger: "swipe-left", action: "navigate", to: "a.lone", line: 1 }] })] },
    { id: "held", layout: [region({ items: [{ to: "", on: [{ trigger: "long-press", action: "open", to: "a.lone", line: 1 }] }] as unknown as Region["items"] })] },
    { id: "nested", layout: [region({ set: { open: { to: "a.lone" } } })] },
    { id: "plain", layout: [region({})] },
  ],
  flows: [
    { id: "first", title: "First run", screens: ["a.home", "a.detail"] },
    { id: "untitled", title: "", screens: ["a.home"] },
  ],
  rulings: [{ cites: [{ screen: "a.home" }] }, { cites: [{ screen: "a.detail" }] }],
} as unknown as Model;

describe("what names a screen", () => {
  it("finds other screens' links, links inside widgets, flows and rulings", () => {
    const uses = usesOf(model, "a.home");
    expect(uses).toEqual({ screens: ["a.detail"], widgets: ["row", "tabs"], flows: ["First run", "untitled"], rulings: 1 });
    expect(brokenBy(uses)).toBe("the screen a.detail; the widgets row, tabs; the flows First run, untitled");
  });

  it("finds the links of a widget's interactions and of what it sets on another widget", () => {
    expect(usesOf(model, "a.lone").widgets).toEqual(["swipe", "held", "nested"]);
  });

  it("is empty for a screen nothing names, in a project without rulings", () => {
    const uses = usesOf({ ...model, rulings: undefined } as unknown as Model, "a.gone");
    expect(uses.rulings).toBe(0);
    expect(brokenBy(uses)).toBe("");
  });

  it("says how many rulings still name the old ID", () => {
    expect(rulingsLeft(0, "a.home")).toBe("");
    expect(rulingsLeft(1, "a.home")).toBe("1 ruling in Gantry still cites a.home: change it there.");
    expect(rulingsLeft(2, "a.home")).toBe("2 rulings in Gantry still cite a.home: change them there.");
  });
});
