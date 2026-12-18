// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Model, Region, Screen, Widget } from "@c65llc/starboard-core";
import { expect, it } from "vitest";
import { widgetRemovalProblem } from "../../src/screens/widget-removal.ts";

function region(more: Partial<Region> = {}): Region {
  return { name: "content", kind: "row", label: "", to: "", requires: "", status: "", platformNote: "", width: "", style: {}, widget: "", inWidget: "", set: {}, children: [], item: null, empty: null, items: [], path: "layout[0]", line: 1, ...more };
}
function widget(id: string, more: Partial<Widget> = {}): Widget {
  return { id, title: id, purpose: "", tokens: "", base: "", layout: [region()], line: 1, ...more };
}
function screen(more: Partial<Screen> = {}): Screen {
  return { id: "outline.editor", title: "Outline", area: "outline", purpose: "", presentation: "", status: {}, platforms: ["macos", "android"], formFactors: ["desktop", "phone"], states: [], layout: [], layouts: {}, edges: [], files: {}, line: 1, ...more };
}
function model(screens: Screen[] = [], widgets: Widget[] = [widget("note-row")]): Pick<Model, "screens" | "widgets"> { return { screens, widgets }; }

it("allows an unreferenced project-owned definition without mutating the model", () => {
  const input = model([screen({ layout: [region({ label: "note-row" })] })]);
  const before = structuredClone(input);
  expect(widgetRemovalProblem(input, "note-row")).toBeUndefined();
  expect(input).toEqual(before);
});
it("names the owning base or missing definition and gives a recovery action", () => {
  expect(widgetRemovalProblem(model([], [widget("note-row", { base: "airframe-shell" })]), "note-row")).toMatch(/airframe-shell.*base/i);
  expect(widgetRemovalProblem(model(), "absent")).toMatch(/absent.*reopen/i);
});
it("refuses references from shared screens, platform layouts, nested children and list items", () => {
  for (const layout of [ [region({ widget: "note-row" })], [region({ children: [region({ widget: "note-row" })] })], [region({ item: region({ widget: "note-row" }) })] ]) {
    for (const variation of [false, true]) {
      const input = model([screen(variation ? { layouts: { phone: layout } } : { layout })]);
      const problem = widgetRemovalProblem(input, "note-row");
      expect(problem).toContain("outline.editor");
      if (variation) expect(problem).toContain("phone");
      expect(problem).toMatch(/remove.*instances.*retry/i);
    }
  }
});
it("refuses nested widget-definition references and names every owning definition", () => {
  const input = model([], [widget("note-row"), widget("container", { layout: [region({ children: [region({ widget: "note-row" })] })] }), widget("listing", { layout: [region({ item: region({ widget: "note-row" }) })] })]);
  const problem = widgetRemovalProblem(input, "note-row");
  expect(problem).toContain("container");
  expect(problem).toContain("listing");
});
