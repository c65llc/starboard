// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Where a region can be dropped on the canvas, and where it ends up: the
// pure half of dragging and of the keyboard move mode. A slot is a position
// in a list of regions (the layout's, or a container's children), drawn as a
// line across the container; none of this decides whether a move is allowed,
// which is core's (moveRegionTo), only where a pointer or an arrow key
// points. Boxes are in the drawing's own SVG units.

import type { Region, RegionBox, RenderLayout } from "@c65llc/starboard-core";

/** What the slots need of core's drawing. */
export type Geometry = Pick<RenderLayout, "root" | "regions">;

/** One position a region can be dropped at. */
export interface Slot {
  /** The list moved into, as moveRegionTo's To: "", layouts.<ff>, or a container's path. */
  into: string;
  /** The position in that list, counted after the moved region is taken out of it. */
  index: number;
  /** Where a region dropped here ends up. */
  path: string;
  /** The drop indicator, in SVG units. */
  line: { x1: number; y1: number; x2: number; y2: number };
  /** What is announced: where this is. */
  label: string;
  /** Whether it is within the moved region's own subtree, where core refuses a move. */
  inside: boolean;
}

/** listPath is the path of the list a container's children are in: layout, layouts.<ff> or <into>.children. */
const listPath = (into: string, root: string) => (into === root ? root || "layout" : `${into}.children`);

/** childPath is the path of the region at index among the children of into. */
export function childPath(into: string, root: string, index: number): string {
  return `${listPath(into, root)}[${index}]`;
}

/**
 * pathAfterMove is where the region at from is once moved into the list
 * `into` names, at index (counted after its removal): the removal shifts
 * the path of a container that follows it in its own list.
 */
export function pathAfterMove(from: string, into: string, index: number, root: string): string {
  const m = /^(.*)\[(\d+)\]$/.exec(from);
  let target = into;
  const list = m?.[1] ?? "";
  const at = m ? /^\[(\d+)\]/.exec(into.slice(list.length)) : null;
  if (m && into.startsWith(list) && at && Number(at[1]) > Number(m[2])) {
    target = `${list}[${Number(at[1]) - 1}]${into.slice(list.length + at[0].length)}`;
  }
  return childPath(target, root, index);
}

interface Container {
  into: string;
  name: string;
  box: RegionBox;
  kids: Region[];
}

/**
 * slots is every position in the layout's own list and in each shown
 * container's children, in tree order. With moving (a region's path), the
 * one position that leaves it where it is is left out, and the positions in
 * its own subtree are marked inside.
 */
export function slots(drawn: Geometry, layout: Region[], root: string, moving?: string): Slot[] {
  const regions = new Map<string, Region>();
  const walk = (list: Region[]) => {
    for (const r of list) {
      regions.set(r.path, r);
      walk(r.children);
      if (r.item) {
        regions.set(r.item.path, r.item);
        walk(r.item.children);
      }
    }
  };
  walk(layout);
  const boxes = new Map(drawn.regions.map((b) => [b.path, b]));

  const containers: Container[] = [{ into: root, name: "the layout", box: drawn.root, kids: layout }];
  for (const b of drawn.regions) {
    const r = regions.get(b.path);
    // An instance and its parts take their regions from the widget, so nothing drops into them.
    if (b.shown && b.axis !== "" && r && !r.widget && !r.inWidget) containers.push({ into: b.path, name: r.name || "item", box: b, kids: r.children });
  }

  const own = moving === undefined ? null : /^(.*)\[(\d+)\]$/.exec(moving);
  const out: Slot[] = [];
  for (const c of containers) {
    const grid = c.box.axis === "grid";
    const column = (c.box.axis || "column") === "column";
    const same = own !== null && listPath(c.into, root) === own[1];
    const at = same ? Number(own[2]) : -1;
    const inside = moving !== undefined && (c.into === moving || c.into.startsWith(`${moving}.`));
    const total = same ? c.kids.length : c.kids.length + 1;
    for (let p = 0; p <= c.kids.length; p++) {
      if (same && (p === at || p === at + 1)) continue;
      const index = same && p > at + 1 ? p - 1 : p;
      const before = p > 0 ? boxes.get(c.kids[p - 1]?.path ?? "") : undefined;
      const after = boxes.get(c.kids[p]?.path ?? "");
      let line: Slot["line"];
      if (grid) {
        // A grid's or wrap's children run in lines that wrap, so a slot is an
        // upright line at the start of the child after it, or the end of the
        // one before when it ends a line, as tall as that child.
        const edge = after?.shown ? { x: after.x, y: after.y, h: after.h } : before?.shown ? { x: before.x + before.w, y: before.y, h: before.h } : null;
        line = edge ? { x1: edge.x, y1: edge.y, x2: edge.x, y2: edge.y + edge.h } : { x1: c.box.x + c.box.w / 2, y1: c.box.y, x2: c.box.x + c.box.w / 2, y2: c.box.y + c.box.h };
      } else {
        const edges: number[] = [];
        if (before?.shown) edges.push(column ? before.y + before.h : before.x + before.w);
        if (after?.shown) edges.push(column ? after.y : after.x);
        const start = column ? c.box.y : c.box.x;
        const length = column ? c.box.h : c.box.w;
        const at1 =
          edges.length > 0
            ? edges.reduce((a, b) => a + b, 0) / edges.length
            : c.kids.length === 0
              ? start + length / 2
              : p === 0
                ? start
                : start + length;
        line = column
          ? { x1: c.box.x, y1: at1, x2: c.box.x + c.box.w, y2: at1 }
          : { x1: at1, y1: c.box.y, x2: at1, y2: c.box.y + c.box.h };
      }
      out.push({
        into: c.into,
        index,
        path: moving === undefined ? childPath(c.into, root, index) : pathAfterMove(moving, c.into, index, root),
        line,
        label: `Into ${c.name}, position ${index + 1} of ${total}`,
        inside,
      });
    }
  }
  return out;
}

/** depth is how many regions deep a container is: 0 for the layout's own list. */
const depth = (path: string) => (path.match(/\[/g) ?? []).length;

/**
 * slotAt is the slot a point (in SVG units) is at: the deepest container
 * whose own box holds it (a child's box may run past its parent's, so this
 * never assumes nesting), then that container's slot nearest along its axis.
 * Null outside every container.
 */
export function slotAt(drawn: Geometry, all: Slot[], x: number, y: number): Slot | null {
  const boxes = new Map(drawn.regions.map((b) => [b.path, b]));
  let best: { into: string; box: RegionBox; depth: number } | null = null;
  for (const into of new Set(all.map((s) => s.into))) {
    const box = boxes.get(into) ?? drawn.root;
    if (x < box.x || x > box.x + box.w || y < box.y || y > box.y + box.h) continue;
    const d = boxes.has(into) ? depth(into) : 0;
    if (!best || d >= best.depth) best = { into, box, depth: d };
  }
  if (!best) return null;
  const column = (best.box.axis || "column") === "column";
  const grid = best.box.axis === "grid";
  const along = column ? y : x;
  let nearest: Slot | null = null;
  let gap = Infinity;
  for (const s of all) {
    if (s.into !== best.into) continue;
    // In a grid, the nearest slot in both directions: the distance to its line.
    const d = grid
      ? Math.hypot(s.line.x1 - x, y < s.line.y1 ? s.line.y1 - y : y > s.line.y2 ? y - s.line.y2 : 0)
      : Math.abs((column ? s.line.y1 : s.line.x1) - along);
    if (d < gap) {
      nearest = s;
      gap = d;
    }
  }
  return nearest;
}

/**
 * refusalText is the sentence a user is shown for core's refusal of an edit:
 * what follows the "op N (<op>): invalid edit: " prefix core puts on it, or
 * the whole message when it has no such prefix.
 */
export function refusalText(message: string): string {
  return message.replace(/^op \d+ \([^)]*\): invalid edit: /, "").trim() || message;
}
