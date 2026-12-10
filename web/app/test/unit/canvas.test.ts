// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Region, RegionBox, RenderLayout } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { childPath, pathAfterMove, refusalText, slotAt, slots } from "../../src/screens/canvas.ts";

function region(name: string, path: string, children: Region[] = []): Region {
  return {
    name,
    kind: "text",
    label: "",
    to: "",
    requires: "",
    status: "",
    platformNote: "",
    width: "",
    style: {},
    widget: "",
    inWidget: "",
    set: {},
    children,
    item: null,
    empty: null,
    items: [],
    path,
    line: 1,
  };
}

const box = (path: string, x: number, y: number, w: number, h: number, axis: RegionBox["axis"] = ""): RegionBox => ({
  path,
  x,
  y,
  w,
  h,
  axis,
  shown: true,
});

/**
 * A 100 x 200 layout under base ("layout" or "layouts.tablet"):
 *   [0] a      a leaf, y 0-40
 *   [1] b      a column, y 40-140, holding c (40-70) and d (70-100)
 *   [2] e      an empty row, y 140-200
 */
function fixture(base = "layout") {
  const root = base === "layout" ? "" : base;
  const p = (s: string) => `${base}${s}`;
  const layout = [
    region("a", p("[0]")),
    region("b", p("[1]"), [region("c", p("[1].children[0]")), region("d", p("[1].children[1]"))]),
    region("e", p("[2]")),
  ];
  const drawn: RenderLayout = {
    svg: "",
    surface: "#ffffff",
    width: 100,
    height: 200,
    root: box(root, 0, 0, 100, 200, "column"),
    regions: [
      box(p("[0]"), 0, 0, 100, 40),
      box(p("[1]"), 0, 40, 100, 100, "column"),
      box(p("[1].children[0]"), 0, 40, 100, 30),
      box(p("[1].children[1]"), 0, 70, 100, 30),
      box(p("[2]"), 0, 140, 100, 60, "row"),
    ],
  };
  return { drawn, layout, root, p };
}

describe("childPath", () => {
  it("is layout[i] at the top, layouts.<ff>[i] in an override, and <into>.children[i] below", () => {
    expect(childPath("", "", 2)).toBe("layout[2]");
    expect(childPath("layouts.tablet", "layouts.tablet", 0)).toBe("layouts.tablet[0]");
    expect(childPath("layout[1]", "", 3)).toBe("layout[1].children[3]");
    expect(childPath("layouts.tablet[1].children[0]", "layouts.tablet", 1)).toBe("layouts.tablet[1].children[0].children[1]");
  });
});

describe("pathAfterMove", () => {
  it("allows for the removal shifting the container's own path", () => {
    expect(pathAfterMove("layout[0]", "layout[2]", 0, "")).toBe("layout[1].children[0]");
  });
  it("a move later in the same list, and one earlier", () => {
    expect(pathAfterMove("layout[0]", "", 2, "")).toBe("layout[2]");
    expect(pathAfterMove("layout[2]", "", 0, "")).toBe("layout[0]");
  });
  it("a move out of and into a container needs no shift", () => {
    expect(pathAfterMove("layout[1].children[0]", "layout[1]", 1, "")).toBe("layout[1].children[1]");
    expect(pathAfterMove("layout[0]", "layout[1].children[0]", 0, "")).toBe("layout[0].children[0].children[0]");
    expect(pathAfterMove("layout[1].children[0]", "layout[1].children[2]", 0, "")).toBe("layout[1].children[1].children[0]");
    expect(pathAfterMove("layout[2]", "layout[1]", 0, "")).toBe("layout[1].children[0]");
    // Nested: the shift is in the list the moved region leaves.
    expect(pathAfterMove("layout[1].children[0]", "layout[1].children[2]", 0, "")).toBe("layout[1].children[1].children[0]");
  });
  it("override: within layouts.tablet", () => {
    const root = "layouts.tablet";
    expect(pathAfterMove("layouts.tablet[0]", "layouts.tablet[2]", 1, root)).toBe("layouts.tablet[1].children[1]");
    expect(pathAfterMove("layouts.tablet[0]", root, 1, root)).toBe("layouts.tablet[1]");
  });
});

describe("slots", () => {
  it("covers the root and each container, in tree order, with a line between two children", () => {
    const { drawn, layout } = fixture();
    const all = slots(drawn, layout, "");
    expect(all.map((s) => `${s.into}|${s.index}`)).toEqual([
      "|0", "|1", "|2", "|3",
      "layout[1]|0", "layout[1]|1", "layout[1]|2",
      "layout[2]|0",
    ]);
    expect(all.every((s) => !s.inside)).toBe(true);
    expect(all.map((s) => s.line.y1).slice(0, 4)).toEqual([0, 40, 140, 200]);
    // A column's line runs across it.
    expect(all[1]?.line).toEqual({ x1: 0, y1: 40, x2: 100, y2: 40 });
    expect(all[5]?.line).toEqual({ x1: 0, y1: 70, x2: 100, y2: 70 });
    expect(all[0]?.label).toBe("Into the layout, position 1 of 4");
    expect(all[5]?.label).toBe("Into b, position 2 of 3");
    expect(all[1]?.path).toBe("layout[1]");
    expect(all[5]?.path).toBe("layout[1].children[1]");
  });

  it("offers no slot inside a widget instance or its parts", () => {
    const { drawn, layout } = fixture();
    const [a, b, e] = layout as [Region, Region, Region];
    const instance = { ...b, widget: "card", children: b.children.map((c) => ({ ...c, inWidget: "card" })) };
    const part = { ...e, inWidget: "card" };
    const into = new Set(slots(drawn, [a, instance, part], "").map((s) => s.into));
    expect([...into]).toEqual([""]);
  });

  it("an empty container gets one slot, a line across its middle", () => {
    const { drawn, layout } = fixture();
    const e = slots(drawn, layout, "").filter((s) => s.into === "layout[2]");
    expect(e).toHaveLength(1);
    expect(e[0]?.label).toBe("Into e, position 1 of 1");
  });

  it("a row container's lines are vertical", () => {
    const { drawn, layout } = fixture();
    const e = slots(drawn, layout, "").find((s) => s.into === "layout[2]");
    expect(e?.line).toEqual({ x1: 50, y1: 140, x2: 50, y2: 200 });
    const row = fixture();
    row.drawn.root.axis = "row";
    row.drawn.regions[0] = box("layout[0]", 0, 0, 40, 200);
    row.drawn.regions[1] = box("layout[1]", 40, 0, 60, 200, "column");
    const top = slots(row.drawn, row.layout, "").filter((s) => s.into === "");
    expect(top[1]?.line).toEqual({ x1: 40, y1: 0, x2: 40, y2: 200 });
  });

  it("with moving: leaves out the no-op slot, keeps the subtree's slots as inside", () => {
    const { drawn, layout } = fixture();
    const all = slots(drawn, layout, "", "layout[1]");
    const top = all.filter((s) => s.into === "");
    // Dropping b at index 1 leaves it where it is; so does the position just after it.
    expect(top.map((s) => s.index)).toEqual([0, 2]);
    expect(top[1]?.line.y1).toBe(200);
    expect(top[1]?.path).toBe("layout[2]");
    expect(top[1]?.label).toBe("Into the layout, position 3 of 3");
    const inside = all.filter((s) => s.inside);
    expect(inside.map((s) => `${s.into}|${s.index}`)).toEqual(["layout[1]|0", "layout[1]|1", "layout[1]|2"]);
    expect(all.filter((s) => !s.inside && s.into !== "")).toHaveLength(1);
  });

  it("with moving in a container: its own list loses only the no-op", () => {
    const { drawn, layout } = fixture();
    const own = slots(drawn, layout, "", "layout[1].children[0]").filter((s) => s.into === "layout[1]");
    expect(own.map((s) => s.index)).toEqual([1]);
    expect(own[0]?.path).toBe("layout[1].children[1]");
    expect(own[0]?.inside).toBe(false);
  });

  it("override: the root slots' into is layouts.tablet and their path layouts.tablet[i]", () => {
    const { drawn, layout, root } = fixture("layouts.tablet");
    const top = slots(drawn, layout, root).filter((s) => s.into === root);
    expect(top.map((s) => s.into)).toEqual(Array(4).fill("layouts.tablet"));
    expect(top.map((s) => s.path)).toEqual([0, 1, 2, 3].map((i) => `layouts.tablet[${i}]`));
    const nested = slots(drawn, layout, root).find((s) => s.into === "layouts.tablet[1]");
    expect(nested?.path).toBe("layouts.tablet[1].children[0]");
  });

  it("a hidden first child: the slot before it is at the container's start, the next at the shown sibling's edge", () => {
    const { drawn, layout } = fixture();
    const hidden = { ...drawn, regions: drawn.regions.map((b) => (b.path === "layout[1].children[0]" ? { ...b, shown: false } : b)) };
    const b = slots(hidden, layout, "").filter((s) => s.into === "layout[1]");
    expect(b.map((s) => s.index)).toEqual([0, 1, 2]);
    // Slot 0 has no shown neighbour; slot 1 only d's top; slot 2 only d's bottom.
    expect(b.map((s) => s.line.y1)).toEqual([40, 70, 100]);
  });

  it("a hidden last child: the slot after it is at the container's end", () => {
    const { drawn, layout } = fixture();
    const hidden = { ...drawn, regions: drawn.regions.map((b) => (b.path === "layout[1].children[1]" ? { ...b, shown: false } : b)) };
    const b = slots(hidden, layout, "").filter((s) => s.into === "layout[1]");
    expect(b.map((s) => s.line.y1)).toEqual([40, 70, 140]);
    // The layout's own last child hidden: its slot after it is the root's bottom edge.
    const top = { ...drawn, regions: drawn.regions.map((b) => (b.path === "layout[2]" ? { ...b, shown: false } : b)) };
    expect(slots(top, layout, "").filter((s) => s.into === "").map((s) => s.line.y1)).toEqual([0, 40, 140, 200]);
  });

  it("a container clipped away has no slots", () => {
    const { drawn, layout } = fixture();
    const clipped = { ...drawn, regions: drawn.regions.map((b) => (b.path === "layout[2]" ? { ...b, shown: false } : b)) };
    expect(slots(clipped, layout, "").some((s) => s.into === "layout[2]")).toBe(false);
  });
});

describe("slotAt", () => {
  const { drawn, layout } = fixture();
  const all = slots(drawn, layout, "");
  const at = (x: number, y: number) => {
    const s = slotAt(drawn, all, x, y);
    return s ? `${s.into}|${s.index}` : null;
  };

  it("over a leaf: the slot before it in its upper half, after it in its lower half", () => {
    expect(at(50, 10)).toBe("|0");
    expect(at(50, 30)).toBe("|1");
  });
  it("inside a container: its own slots, not the parent's", () => {
    expect(at(50, 50)).toBe("layout[1]|0");
    expect(at(50, 90)).toBe("layout[1]|2");
  });
  it("inside an empty container: its one slot", () => {
    expect(at(50, 170)).toBe("layout[2]|0");
  });
  it("with moving: points in the moved region's own subtree find its inside slots, which the drag shows refused", () => {
    const moving = slots(drawn, layout, "", "layout[1]");
    const hit = slotAt(drawn, moving, 50, 90);
    expect(hit).toMatchObject({ into: "layout[1]", index: 2, inside: true });
    // Outside it, the layout's own slots, none inside.
    expect(slotAt(drawn, moving, 50, 10)).toMatchObject({ into: "", index: 0, inside: false });
    // With the inside slots left out (the keyboard's list), the same point finds the layout's nearest.
    const outside = moving.filter((s) => !s.inside);
    expect(slotAt(drawn, outside, 50, 90)).toMatchObject({ into: "", inside: false });
  });
  it("outside the root: none", () => {
    expect(at(150, 10)).toBeNull();
    expect(at(50, 250)).toBeNull();
  });
  it("picks the deepest container by its own box, even when a child's box pokes out of its parent's", () => {
    const poke = fixture();
    // c is a container whose box runs past b's bottom, into e's area.
    poke.drawn.regions[2] = box("layout[1].children[0]", 0, 40, 100, 130, "column");
    const c = poke.layout[1]?.children[0];
    if (c) c.children = [region("x", "layout[1].children[0].children[0]")];
    poke.drawn.regions.push(box("layout[1].children[0].children[0]", 0, 40, 100, 20));
    const s = slots(poke.drawn, poke.layout, "");
    const hit = slotAt(poke.drawn, s, 50, 150);
    expect(hit?.into).toBe("layout[1].children[0]");
  });
});

describe("grid slots", () => {
  /**
   * A 100 x 100 grid of three 40 x 40 cells, two to a line:
   *   [0] at (0, 0), [1] at (50, 0), [2] at (0, 50).
   */
  function grid() {
    const kids = [region("a", "layout[0].children[0]"), region("b", "layout[0].children[1]"), region("c", "layout[0].children[2]")];
    const layout = [region("g", "layout[0]", kids)];
    const drawn: RenderLayout = {
      svg: "",
      surface: "#ffffff",
      width: 100,
      height: 100,
      root: box("", 0, 0, 100, 100, "column"),
      regions: [
        box("layout[0]", 0, 0, 100, 100, "grid"),
        box("layout[0].children[0]", 0, 0, 40, 40),
        box("layout[0].children[1]", 50, 0, 40, 40),
        box("layout[0].children[2]", 0, 50, 40, 40),
      ],
    };
    return { drawn, layout };
  }

  it("draws each slot upright at the start of the child after it, or the end of the last", () => {
    const { drawn, layout } = grid();
    const all = slots(drawn, layout, "").filter((s) => s.into === "layout[0]");
    expect(all.map((s) => s.line)).toEqual([
      { x1: 0, y1: 0, x2: 0, y2: 40 },
      { x1: 50, y1: 0, x2: 50, y2: 40 },
      { x1: 0, y1: 50, x2: 0, y2: 90 },
      { x1: 40, y1: 50, x2: 40, y2: 90 },
    ]);
  });

  it("finds the nearest slot in both directions", () => {
    const { drawn, layout } = grid();
    const all = slots(drawn, layout, "");
    // On the second line, by the end of its one cell: after c, not between a and b.
    expect(slotAt(drawn, all, 44, 70)?.index).toBe(3);
    expect(slotAt(drawn, all, 2, 70)?.index).toBe(2);
    expect(slotAt(drawn, all, 48, 10)?.index).toBe(1);
  });

  it("puts an empty grid's one slot in its middle", () => {
    const layout = [region("g", "layout[0]")];
    const drawn: RenderLayout = {
      svg: "",
      surface: "#ffffff",
      width: 100,
      height: 100,
      root: box("", 0, 0, 100, 100, "column"),
      regions: [box("layout[0]", 0, 0, 100, 100, "grid")],
    };
    const mine = slots(drawn, layout, "").filter((s) => s.into === "layout[0]");
    expect(mine.map((s) => s.line)).toEqual([{ x1: 50, y1: 0, x2: 50, y2: 100 }]);
  });
});

describe("refusalText", () => {
  it("strips core's op prefix", () => {
    expect(refusalText("op 0 (moveRegionTo): invalid edit: a region cannot move into itself")).toBe("a region cannot move into itself");
  });
  it("keeps a sentence that holds a colon", () => {
    expect(refusalText("op 2 (moveRegionTo): invalid edit: no such list: layout[9]")).toBe("no such list: layout[9]");
  });
  it("is the whole message when it is not an edit's refusal", () => {
    expect(refusalText("worker stopped: out of memory")).toBe("worker stopped: out of memory");
    expect(refusalText("something else")).toBe("something else");
  });
});
