// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Region, RegionBox } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";
import { insertionTarget, sameTarget, targetKey, targetedEdit, targetSelection } from "../../src/screens/target.ts";

describe("editor document targets", () => {
  it("distinguishes a widget from a screen with the same ID", () => {
    const screen = { screen: "shared" };
    const widget = { widget: "shared" };
    expect(targetKey(screen)).not.toBe(targetKey(widget));
    expect(sameTarget({ ...screen, region: "layout[0]" }, screen)).toBe(true);
    expect(sameTarget({ ...widget, region: "layout[0]" }, widget)).toBe(true);
    expect(sameTarget(screen, widget)).toBe(false);
    expect(sameTarget(widget, screen)).toBe(false);
    expect(sameTarget({ screen: "other" }, screen)).toBe(false);
  });

  it("selects the target and optional region without retaining another document", () => {
    expect(targetSelection({ screen: "home" })).toEqual({ screen: "home" });
    expect(targetSelection({ widget: "toolbar" }, "layout[0]")).toEqual({ widget: "toolbar", region: "layout[0]" });
  });

  it("scopes edits exclusively to the chosen document without mutating the command", () => {
    const op = { op: "set" as const, screen: "stale-screen", widget: "stale-widget", path: "layout[0]", key: "label", value: "Shared title" };
    expect(targetedEdit({ widget: "toolbar" }, op)).toEqual({ op: "set", widget: "toolbar", path: "layout[0]", key: "label", value: "Shared title" });
    expect(targetedEdit({ screen: "home" }, op)).toEqual({ op: "set", screen: "home", path: "layout[0]", key: "label", value: "Shared title" });
    expect(op.screen).toBe("stale-screen");
    expect(op.widget).toBe("stale-widget");
  });
});


const rootRegion = (kind = "column"): Region => ({ name: "root", kind, label: "", to: "", requires: "", status: "", platformNote: "", width: "", style: {}, widget: "", inWidget: "", set: {}, children: [], item: null, empty: null, items: [], path: "layout[0]", line: 1 });
const rootBox: RegionBox = { path: "layout[0]", x: 8, y: 8, w: 360, h: 100, axis: "column", shown: true };

describe("widget insertion destinations", () => {
  it("inserts inside the single root without changing ordinary screen insertion", () => {
    const root = rootRegion();
    expect(insertionTarget({ widget: "toolbar" }, [root], "", undefined, [rootBox])).toEqual({ into: "layout[0]", index: 0, path: "layout[0].children[0]" });
    expect(insertionTarget({ screen: "home" }, [root], "", undefined, [rootBox])).toEqual({ into: "", index: 1, path: "layout[1]" });
  });

  it("does not add a second root beside a leaf or inside an inherited instance", () => {
    expect(insertionTarget({ widget: "toolbar" }, [rootRegion("text")], "", undefined, [{ ...rootBox, axis: "" }])).toBeUndefined();
    expect(insertionTarget({ widget: "toolbar" }, [{ ...rootRegion(), widget: "shared" }], "", undefined, [rootBox])).toBeUndefined();
    expect(insertionTarget({ widget: "toolbar" }, [], "", undefined, [])).toEqual({ into: "", index: 0, path: "layout[0]" });
  });

  it("adds inside a selected list-row container which cannot have siblings", () => {
    const item = { ...rootRegion("row"), path: "layout[0].item" };
    const root = { ...rootRegion("list"), item };
    expect(insertionTarget({ widget: "rows" }, [root], "", item.path, [{ ...rootBox, axis: "" }, { ...rootBox, path: item.path, axis: "row" }])).toEqual({ into: item.path, index: 0, path: "layout[0].item.children[0]" });
  });
});
