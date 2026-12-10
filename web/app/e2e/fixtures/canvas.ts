// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The example project with three screens added for the canvas specs: one
// whose layout names two regions alike, one so long that the phone body
// clips its tail away, and one with a text and an empty section, one with two leaves, a bar and, last (a section fills the rest of the body), a section,
// one whose bar holds eight actions, each narrower than the label field,
// and one with a three-column grid of five media cells.

import { REGISTRY } from "../helpers.ts";
import type { Files } from "../helpers.ts";
import { travelApp } from "./travel-app.ts";

export const DUPLICATES = "demo.duplicates";
export const OVERFLOW = "demo.overflow";
export const MOVES = "demo.moves";
export const EMPTY = "demo.empty";
export const BARE = "demo.bare";
export const NARROW = "demo.narrow";
export const GRID = "demo.grid";

/** The number of regions in the overflowing screen: far more than a phone body holds. */
export const OVERFLOW_REGIONS = 40;

const header = (title: string) =>
  `    title: ${title}\n    area: demo\n    purpose: A screen for the canvas specs.\n    presentation: root\n`;

/** canvasProject is travelApp() plus the DUPLICATES, OVERFLOW and MOVES screens. */
export function canvasProject(): Files {
  const files = travelApp();
  const long = Array.from({ length: OVERFLOW_REGIONS }, (_, i) => `      - {region: row-${i + 1}, kind: text, label: Row ${i + 1}}\n`).join("");
  files[REGISTRY] +=
    `  ${DUPLICATES}:\n${header("Duplicates")}    layout:\n` +
    `      - region: group\n        kind: section\n        children:\n` +
    `          - {region: same, kind: text, label: First}\n` +
    `      - {region: same, kind: text, label: Second}\n` +
    `  ${MOVES}:\n${header("Moves")}    layout:\n` +
    `      - {region: intro, kind: text, label: Intro}\n` +
    `      - {region: outro, kind: text, label: Outro}\n` +
    `      - region: bar\n        kind: bar\n        children:\n` +
    `          - {region: title, kind: header, label: Title}\n` +
    `          - {region: settings, kind: action, label: Settings}\n` +
    `      - region: group\n        kind: section\n        children:\n` +
    `          - {region: inner, kind: text, label: Inner}\n` +
    `  ${EMPTY}:\n${header("Empty")}    layout:\n` +
    `      - {region: intro, kind: text, label: Intro}\n` +
    `      - region: hollow\n        kind: section\n        children: []\n` +
    `  ${BARE}:\n${header("Bare")}    layout: []\n` +
    `  ${NARROW}:\n${header("Narrow")}    layout:\n      - region: tools\n        kind: bar\n        children:\n` +
    Array.from({ length: 8 }, (_, i) => `          - {region: tool-${i + 1}, kind: action, label: T${i + 1}}\n`).join("") +
    `  ${GRID}:\n${header("Grid")}    layout:\n      - region: cells\n        kind: grid\n        columns: 3\n        children:\n` +
    ["a", "b", "c", "d", "e"].map((c) => `          - {region: cell-${c}, kind: media, label: Cell ${c.toUpperCase()}}\n`).join("") +
    `  ${OVERFLOW}:\n${header("Overflow")}    layout:\n${long}`;
  return files;
}
