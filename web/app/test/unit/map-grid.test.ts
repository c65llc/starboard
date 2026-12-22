// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";

import type { MapEdge, MapNode } from "../../src/map/graph.ts";
import { gridLayout } from "../../src/map/grid.ts";
import type { Cell, Grid } from "../../src/map/grid.ts";

const cell = (id: string, area = "a", width = 150): Cell => ({ node: { id, area, areaIndex: 0 } as MapNode, width, height: 56 });
const edge = (from: string, to: string, label = ""): MapEdge => ({ id: `${from}>${to}`, from, to, label, twoWay: false, proposed: false }) as unknown as MapEdge;
const width = (text: string) => text.length * 6;

/** Nine screens in three rows of three, every one linked to every other. */
const names = ["s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"];
const everything = names.flatMap((from) => names.filter((to) => to !== from).map((to) => edge(from, to)));

const segments = (grid: Grid) =>
  grid.edges.flatMap(({ edge: { id }, points }) => points.slice(1).map((to, i) => ({ id, from: points[i] ?? to, to })));

/** the is value, which the test needs to be there. */
function the<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("missing from the layout");
  return value;
}

describe("gridLayout", () => {
  it("fills rows in order", () => {
    const { nodes } = gridLayout(names.slice(0, 5).map((n) => cell(n)), [], 3, width);
    expect(nodes.map((n) => n.y === nodes[0]?.y)).toEqual([true, true, true, false, false]);
    expect(nodes[3]?.x).toBe(nodes[0]?.x);
  });

  it("starts and ends every link on its screens, in straight lines", () => {
    const grid = gridLayout(names.map((n) => cell(n)), everything, 3, width);
    expect(grid.edges).toHaveLength(72);
    for (const { edge: e, points } of grid.edges) {
      for (const [id, point] of [[e.from, points[0]], [e.to, points.at(-1)]] as const) {
        const [x, y] = the(point);
        const n = the(grid.nodes.find((p) => p.node.id === id));
        expect([n.x, n.x + n.width]).toContain(x);
        expect(y).toBeGreaterThan(n.y);
        expect(y).toBeLessThan(n.y + n.height);
      }
    }
    for (const { from, to } of segments(grid)) expect(from[0] === to[0] || from[1] === to[1]).toBe(true);
  });

  it("runs no link behind a screen, and stays inside the drawing", () => {
    const grid = gridLayout(names.map((n) => cell(n)), everything, 3, width);
    for (const { from, to } of segments(grid)) {
      const [x1, x2] = [Math.min(from[0], to[0]), Math.max(from[0], to[0])];
      const [y1, y2] = [Math.min(from[1], to[1]), Math.max(from[1], to[1])];
      expect(x1).toBeGreaterThanOrEqual(0);
      expect(x2).toBeLessThanOrEqual(grid.width);
      expect(y1).toBeGreaterThanOrEqual(0);
      expect(y2).toBeLessThanOrEqual(grid.height);
      for (const n of grid.nodes) expect(x1 < n.x + n.width && x2 > n.x && y1 < n.y + n.height && y2 > n.y).toBe(false);
    }
  });

  it("lays no link along another", () => {
    const grid = gridLayout(names.map((n) => cell(n)), everything, 3, width);
    const vertical = segments(grid).filter(({ from, to }) => from[0] === to[0] && from[1] !== to[1]);
    for (const a of vertical) {
      for (const b of vertical) {
        if (a.id >= b.id || a.from[0] !== b.from[0]) continue;
        const [a1, a2] = [a.from[1], a.to[1]].sort((x, y) => x - y) as [number, number];
        const [b1, b2] = [b.from[1], b.to[1]].sort((x, y) => x - y) as [number, number];
        expect(Math.min(a2, b2) - Math.max(a1, b1), `${a.id} and ${b.id}`).toBeLessThanOrEqual(0);
      }
    }
  });

  it("puts a label at the end with room for it, clear of the screens, and leaves it out where there is none", () => {
    const cells = names.map((n) => cell(n));
    const roomy = gridLayout(cells, [edge("s0", "s1", "open"), edge("s1", "s0", "back")], 3, width);
    for (const { label } of roomy.edges) {
      const l = the(label);
      for (const n of roomy.nodes) expect(l.x < n.x + n.width && l.x + l.width > n.x && l.y < n.y + n.height && l.y + l.height > n.y).toBe(false);
    }
    const crowded = gridLayout(cells, everything.map((e) => ({ ...e, label: "open" })), 3, width);
    expect(crowded.edges.some((e) => e.label === undefined)).toBe(true);
  });

  it("leaves a label too long for the gutter to the panel", () => {
    expect(gridLayout([cell("s0"), cell("s1")], [edge("s0", "s1", "a-very-long-region-name/with-a-part")], 2, width).edges[0]?.label).toBeUndefined();
  });

  it("names each area over its first screen in every row", () => {
    const { lanes, nodes } = gridLayout([cell("a.1"), cell("a.2"), cell("b.1", "b"), cell("b.2", "b"), cell("c", "")], [], 3, width);
    expect(lanes.map((l) => [l.area, l.named])).toEqual([["a", true], ["b", true], ["b", true], ["(no area)", false]]);
    const first = the(nodes[0]);
    expect(lanes[0]).toMatchObject({ x: first.x, width: first.width });
    expect(new Set(lanes.map((l) => l.key)).size).toBe(4);
  });

  it("leaves out a link to a screen that is not there", () => {
    expect(gridLayout([cell("s0"), cell("s1")], [edge("s0", "gone")], 2, width).edges).toEqual([]);
  });
});
