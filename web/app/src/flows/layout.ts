// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Where the flow canvas puts each card and line. A flow file holds no
// positions: the cards arrange themselves, left to right in the order the
// person goes, laid out by the app map's ELK (map/engine.ts). A line leaves
// from its move's own row and each line into a card has its own place on the
// card's edge, so two never run into one another there.

import type { FlowPath, FlowPlace } from "@c65llc/starboard-core";
import type { ElkNode } from "elkjs/lib/elk-api.js";

import type { Elk } from "../map/layout.ts";
import { stopKey } from "./path.ts";

export const CARD_WIDTH = 236;
export const ROW_HEIGHT = 32;
const SCREEN_HEAD = 64;
const MOMENT_HEAD = 48;
/** Room round the drawing, for the lines and dots at its edge. */
const PAD = 24;

export const headHeight = (place: Pick<FlowPlace, "moment">): number => (place.moment ? MOMENT_HEAD : SCREEN_HEAD);
/** A card's height: its head, a row for each move, and the row that adds one. */
export const cardHeight = (place: Pick<FlowPlace, "moment" | "moves">): number => headHeight(place) + ROW_HEIGHT * (place.moves.length + 1);
/** Where the dot of the move at index at is, from the card's top; at the moves' count, the dot that adds one. */
export const dotTop = (place: Pick<FlowPlace, "moment">, at: number): number => headHeight(place) + ROW_HEIGHT * at + ROW_HEIGHT / 2;

export interface PlacedCard {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlacedLine {
  /** The place the line leaves, and which of its moves it is. */
  key: string;
  move: number;
  to: string;
  points: { x: number; y: number }[];
}

export interface FlowLayout {
  /** The path it is a layout of: a line of another path's is never matched with this one's moves. */
  path: FlowPath;
  width: number;
  height: number;
  cards: ReadonlyMap<string, PlacedCard>;
  lines: PlacedLine[];
}

const OPTIONS = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.edgeRouting": "ORTHOGONAL",
  "elk.randomSeed": "1",
  "elk.spacing.nodeNode": "36",
  "elk.spacing.edgeNode": "26",
  "elk.spacing.edgeEdge": "14",
  "elk.layered.spacing.nodeNodeBetweenLayers": "80",
  "elk.layered.spacing.edgeNodeBetweenLayers": "28",
  "elk.layered.spacing.edgeEdgeBetweenLayers": "14",
  // The file's order is the person's: cards in a column keep it, so moving one past another is an edit to the file.
  "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
  "elk.layered.cycleBreaking.strategy": "DEPTH_FIRST",
  "elk.layered.feedbackEdges": "true",
};

/** startOf is the key of the place path starts at: the first on the entry screen, which a flow may come back to in another state. */
export function startOf(path: FlowPath, entry: string): string | undefined {
  const start = entry === "" ? undefined : path.places.find((p) => p.screen === entry);
  return start && stopKey(start);
}

/** layoutFlow places path's cards, starting from the screen the flow starts on. */
export async function layoutFlow(path: FlowPath, entry: string, elk: Elk): Promise<FlowLayout> {
  const { places } = path;
  // IDs by position: a stop's own words may hold anything.
  const at = new Map(places.map((p, i) => [stopKey(p), i]));
  const edges = places.flatMap((p, i) => p.moves.map((m, move) => ({ id: `${i}.${move}`, from: i, move, to: at.get(stopKey(m.to)) ?? i })));
  const start = startOf(path, entry);
  const isStart = (p: FlowPlace) => stopKey(p) === start;
  const children: ElkNode[] = places
    .map((p, i) => {
      const into = edges.filter((e) => e.to === i);
      return {
        id: `c${i}`,
        width: CARD_WIDTH,
        height: cardHeight(p),
        layoutOptions: { "elk.portConstraints": "FIXED_POS", ...(isStart(p) ? { "elk.layered.layering.layerConstraint": "FIRST" } : {}) },
        ports: [
          ...into.map((e, n) => ({ id: `in${e.id}`, x: 0, y: (headHeight(p) * (n + 1)) / (into.length + 1), width: 0, height: 0, layoutOptions: { "elk.port.side": "WEST" } })),
          ...p.moves.map((_, move) => ({ id: `out${i}.${move}`, x: CARD_WIDTH, y: dotTop(p, move), width: 0, height: 0, layoutOptions: { "elk.port.side": "EAST" } })),
        ],
      };
    })
    // Depth-first from the first child: the flow reads from where it starts.
    .sort((a, b) => Number(isStart(places[Number(b.id.slice(1))] as FlowPlace)) - Number(isStart(places[Number(a.id.slice(1))] as FlowPlace)));
  const out = await elk.layout({
    id: "flow",
    layoutOptions: OPTIONS,
    children,
    edges: edges.map((e) => ({ id: e.id, sources: [`out${e.id}`], targets: [`in${e.id}`] })),
  });
  const cards = new Map<string, PlacedCard>();
  for (const c of out.children ?? []) {
    const place = places[Number(c.id.slice(1))];
    if (place) cards.set(stopKey(place), { x: PAD + (c.x ?? 0), y: PAD + (c.y ?? 0), width: c.width ?? 0, height: c.height ?? 0 });
  }
  const routed = new Map((out.edges ?? []).map((e) => [e.id, e.sections?.[0]]));
  const lines = edges.flatMap((e) => {
    const section = routed.get(e.id);
    const [from, to] = [places[e.from], places[e.to]];
    if (!section || !from || !to) return [];
    const points = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map((p) => ({ x: PAD + p.x, y: PAD + p.y }));
    return [{ key: stopKey(from), move: e.move, to: stopKey(to), points }];
  });
  return { path, width: Math.ceil((out.width ?? 0) + PAD * 2), height: Math.ceil((out.height ?? 0) + PAD * 2), cards, lines };
}

/** How far a line's corner is rounded. */
const CORNER = 9;

/** linePath is a line as an SVG path, its corners rounded. */
export function linePath(points: readonly { x: number; y: number }[]): string {
  return points
    .map((p, i) => {
      const before = points[i - 1];
      const after = points[i + 1];
      if (!before) return `M${p.x} ${p.y}`;
      if (!after) return `L${p.x} ${p.y}`;
      const lengths = [Math.hypot(p.x - before.x, p.y - before.y), Math.hypot(after.x - p.x, after.y - p.y)] as const;
      const r = Math.min(CORNER, lengths[0] / 2, lengths[1] / 2);
      const toward = (q: { x: number; y: number }, length: number) => (length === 0 ? `${p.x} ${p.y}` : `${p.x + ((q.x - p.x) * r) / length} ${p.y + ((q.y - p.y) * r) / length}`);
      return `L${toward(before, lengths[0])}Q${p.x} ${p.y} ${toward(after, lengths[1])}`;
    })
    .join("");
}

/** columnOrder is the keys of the cards sharing key's column, top to bottom, with key's card at y. */
export function columnOrder(layout: FlowLayout, key: string, y: number): string[] {
  const own = layout.cards.get(key);
  if (!own) return [];
  return [...layout.cards]
    .filter(([, c]) => Math.abs(c.x - own.x) < CARD_WIDTH)
    .map(([k, c]) => ({ k, y: k === key ? y : c.y }))
    .sort((a, b) => a.y - b.y)
    .map(({ k }) => k);
}
