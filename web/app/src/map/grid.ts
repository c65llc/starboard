// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A map drawn as rows of screens, for an app whose layered map (layout.ts)
// is one long row nobody can read whole. The screens keep their reading
// order, area by area, and fill a grid as words fill lines. Links run only
// in the gutters between the grid's columns and rows, each in a track of
// its own where it would lie over another, so none passes behind a screen.
// (ELK can wrap a layered map itself, but it leaves some links ending at
// nothing.)

import type { MapEdge, MapNode } from "./graph.ts";
import type { Lane, PlacedEdge, PlacedNode } from "./layout.ts";

/** A screen to place, and how large it is drawn. */
export interface Cell {
  node: MapNode;
  width: number;
  height: number;
}

export interface Grid {
  width: number;
  height: number;
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  lanes: Lane[];
}

/** The space between two tracks, and between a track and a screen. */
const TRACK = 8;
const CLEAR = 14;
/** The least a gutter between columns is. */
const GUTTER = 48;
/** The room over each row for its areas' names. */
export const AREA_HEAD = 24;
const LABEL_HEIGHT = 14;
/** The widest label drawn; a longer one is left to the panel and the table. */
const LABEL_MAX = 130;
/** Where a label starts, clear of the arrowhead at the screen's side. */
const ARROW = 13;

type Side = "left" | "right";
interface Port {
  cell: number;
  side: Side;
  /** Where the link's other end is, for the order of the ports on a side. */
  towards: number;
  y: number;
}
interface Route {
  edge: MapEdge;
  from: Port;
  to: Port;
  /** The gutters between columns it runs down: one, or one at each end with a row's gutter between. */
  vertical: number[];
  horizontal: number | null;
  tracks: number[];
  rowTrack: number;
}

/** pack gives each span the first track in which it lies clear of those already there, and says how many it took. */
function pack(spans: { from: number; to: number; take(track: number): void }[]): number {
  const ends: number[] = [];
  for (const span of [...spans].sort((a, b) => a.from - b.from || a.to - b.to)) {
    let track = ends.findIndex((end) => end < span.from);
    if (track < 0) track = ends.length;
    ends[track] = span.to;
    span.take(track);
  }
  return ends.length;
}

/**
 * gridLayout places cells, in order, columns to a row, and routes edges
 * between them. labelWidth is how wide a label is drawn.
 */
export function gridLayout(cells: Cell[], edges: MapEdge[], columns: number, labelWidth: (text: string) => number): Grid {
  const at = new Map(cells.map((c, i) => [c.node.id, i]));
  const row = (i: number) => Math.floor(i / columns);
  const column = (i: number) => i % columns;
  const rows = Math.ceil(cells.length / columns);
  const ports: Port[] = [];
  const port = (cell: number, side: Side, other: number): Port => {
    const p = { cell, side, towards: row(other) * columns * 2 + column(other), y: 0 };
    ports.push(p);
    return p;
  };

  const routes: Route[] = [];
  for (const edge of edges) {
    const a = at.get(edge.from);
    const b = at.get(edge.to);
    if (a === undefined || b === undefined) continue;
    const across = column(b) - column(a);
    // Gutter n is left of column n, so a cell's right side is on gutter n + 1.
    const [out, into]: [Side, Side] = across > 0 ? ["right", "left"] : across < 0 ? ["left", "right"] : ["right", "right"];
    const gutter = (cell: number, side: Side) => column(cell) + (side === "right" ? 1 : 0);
    const [first, last] = [gutter(a, out), gutter(b, into)];
    routes.push({
      edge,
      from: port(a, out, b),
      to: port(b, into, a),
      vertical: first === last ? [first] : [first, last],
      // The row gutter over the lower of two rows is between them; over a screen's own row when both are in it.
      horizontal: first === last ? null : Math.max(row(a), row(b)),
      tracks: [],
      rowTrack: 0,
    });
  }

  // The ports of a side share its height, in the order of what they lead to.
  const sides = new Map<string, Port[]>();
  for (const p of ports) {
    const key = `${p.cell}:${p.side}`;
    sides.set(key, [...(sides.get(key) ?? []), p]);
  }
  for (const side of sides.values()) {
    side.sort((a, b) => a.towards - b.towards);
    side.forEach((p, i) => {
      p.y = ((cells[p.cell]?.height ?? 0) * (i + 1)) / (side.length + 1);
    });
  }

  // Tracks first, on a grid where every row and gutter has the same size: only the order matters to them.
  const rowTracks = Array.from({ length: rows }, (_, r) =>
    pack(
      routes
        .filter((route) => route.horizontal === r)
        .map((route) => {
          const [a = 0, b = 0] = route.vertical;
          return { from: Math.min(a, b), to: Math.max(a, b), take: (track: number) => (route.rowTrack = track) };
        }),
    ),
  );
  const level = (r: number, y: number) => r * 1000 + y;
  const end = (p: Port) => level(row(p.cell), p.y);
  const gutterTracks = Array.from({ length: columns + 1 }, (_, g) =>
    pack(
      routes.flatMap((route) =>
        route.vertical.flatMap((gutter, i) => {
          if (gutter !== g) return [];
          const across = route.horizontal === null ? null : level(route.horizontal, -500 + route.rowTrack);
          const [y1, y2] = across === null ? [end(route.from), end(route.to)] : [i === 0 ? end(route.from) : end(route.to), across];
          return [{ from: Math.min(y1, y2), to: Math.max(y1, y2), take: (track: number) => (route.tracks[i] = track) }];
        }),
      ),
    ),
  );

  // A link's label sits at whichever end has more room, beside the screen; where the ports are closer than a line of text it has none.
  const spacing = (p: Port) => (cells[p.cell]?.height ?? 0) / ((sides.get(`${p.cell}:${p.side}`)?.length ?? 0) + 1);
  const labelled = new Map<Route, Port>();
  for (const route of routes) {
    const roomier = spacing(route.from) >= spacing(route.to) ? route.from : route.to;
    if (route.edge.label && labelWidth(route.edge.label) <= LABEL_MAX && spacing(roomier) >= LABEL_HEIGHT) labelled.set(route, roomier);
  }
  const labelRoom = (g: number, side: Side) =>
    Math.max(0, ...[...labelled].filter(([, p]) => p.side === side && column(p.cell) + (side === "right" ? 1 : 0) === g).map(([route]) => ARROW + labelWidth(route.edge.label ?? "")));

  // Then the sizes, and so the places.
  const columnWidth = Array.from({ length: columns }, (_, c) => Math.max(0, ...cells.filter((_cell, i) => column(i) === c).map((cell) => cell.width)));
  const gutters = gutterTracks.map((tracks, g) => {
    // Labels lie between the screens on either side and the tracks.
    const [before, after] = [labelRoom(g, "right"), labelRoom(g, "left")];
    const inner = g > 0 && g < columns;
    const width = before + after + 2 * CLEAR + Math.max(0, tracks - 1) * TRACK;
    return { first: before + CLEAR, width: tracks === 0 && !inner ? CLEAR : inner ? Math.max(GUTTER, width) : width };
  });
  const gutterX: number[] = [];
  const columnX: number[] = [];
  let x = 0;
  gutters.forEach((gutter, g) => {
    gutterX.push(x);
    x += gutter.width;
    if (g < columns) {
      columnX.push(x);
      x += columnWidth[g] ?? 0;
    }
  });
  const rowY: number[] = [];
  const rowGutterY: number[] = [];
  let y = 0;
  for (let r = 0; r < rows; r++) {
    rowGutterY.push(y + CLEAR);
    y += CLEAR * 2 + Math.max(0, (rowTracks[r] ?? 0) - 1) * TRACK + AREA_HEAD;
    rowY.push(y);
    y += Math.max(0, ...cells.filter((_cell, i) => row(i) === r).map((cell) => cell.height));
  }

  const nodes: PlacedNode[] = cells.map((cell, i) => ({ ...cell, x: columnX[column(i)] ?? 0, y: rowY[row(i)] ?? 0 }));
  const place = (p: Port): [number, number] => {
    const node = nodes[p.cell];
    return node ? [p.side === "right" ? node.x + node.width : node.x, node.y + p.y] : [0, 0];
  };
  const placedEdges = routes.map((route) => {
    const [start, stop] = [place(route.from), place(route.to)];
    const down = (i: number) => {
      const g = route.vertical[i] ?? 0;
      return (gutterX[g] ?? 0) + (gutters[g]?.first ?? 0) + (route.tracks[i] ?? 0) * TRACK;
    };
    const points: [number, number][] = [start, [down(0), start[1]]];
    if (route.horizontal === null) points.push([down(0), stop[1]]);
    else {
      const over = (rowGutterY[route.horizontal] ?? 0) + route.rowTrack * TRACK;
      points.push([down(0), over], [down(1), over], [down(1), stop[1]]);
    }
    points.push(stop);
    const placed: PlacedEdge = { edge: route.edge, points };
    const p = labelled.get(route);
    if (p) {
      const [px, py] = place(p);
      const width = labelWidth(route.edge.label ?? "");
      placed.label = { x: p.side === "right" ? px + ARROW : px - width - ARROW, y: py - LABEL_HEIGHT / 2, width, height: LABEL_HEIGHT };
    }
    return placed;
  });

  // An area is named over its first screen in each row it has screens in.
  const lanes: Lane[] = [];
  nodes.forEach(({ node, ...box }, i) => {
    const before = i % columns === 0 ? undefined : nodes[i - 1]?.node;
    if (before?.area === node.area) return;
    lanes.push({ key: `${node.area}:${row(i)}`, area: node.area || "(no area)", named: node.area !== "", x: box.x, y: box.y - AREA_HEAD, width: box.width });
  });
  return { width: x, height: y + CLEAR, nodes, edges: placedEdges, lanes };
}
