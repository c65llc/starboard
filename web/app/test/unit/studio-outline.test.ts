// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";
import type { Region } from "@c65llc/starboard-core";

import { filterTreeRows, treeRows } from "../../src/screens/logic.ts";

const node = (name: string, path: string, children: Region[] = []): Region => ({
  name, path, children, kind: children.length ? "section" : "field", label: name,
} as Region);

describe("workspace outline filtering", () => {
  const rows = treeRows([
    node("credentials", "layout[0]", [
      node("email", "layout[0].children[0]"),
      node("password", "layout[0].children[1]"),
    ]),
    node("actions", "layout[1]"),
  ]);
  it("returns matching nodes with their ancestors and rebases tree positions", () => {
    expect(filterTreeRows(rows, " passWord ").map(row => [row.region.name, row.parent, row.index, row.count, row.movable]))
      .toEqual([["credentials", -1, 0, 1, false], ["password", 0, 0, 1, false]]);
  });
  it("preserves unfiltered editing and reports an empty matching tree", () => {
    expect(filterTreeRows(rows, " ")).toBe(rows);
    expect(filterTreeRows(rows, "never found")).toEqual([]);
  });
});
