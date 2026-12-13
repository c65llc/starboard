// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { EditOp, Region, RegionBox, Screen } from "@c65llc/starboard-core";
import { insertAt, treeRows } from "./logic.ts";
import type { Selection } from "../state.ts";

/** The layout data shared by screens and single-root widget definitions. */
export type LayoutDocument = Pick<Screen, "id" | "title" | "layout"> & Partial<Pick<Screen, "layouts">>;

/** Exactly one canonical edit scope; widget and screen IDs have separate namespaces. */
export type LayoutTarget = { screen: string; widget?: never } | { widget: string; screen?: never };

/** targetKey keeps drawings and delayed gestures scoped even when IDs coincide. */
export function targetKey(target: LayoutTarget): string {
  return target.widget === undefined ? `screen:${target.screen}` : `widget:${target.widget}`;
}

/** sameTarget ignores the selected region while keeping document namespaces distinct. */
export function sameTarget(selection: Selection, target: LayoutTarget): boolean {
  return selection.screen === target.screen && selection.widget === target.widget;
}

/** targetSelection creates a fresh selection for a document and optional region. */
export function targetSelection(target: LayoutTarget, path?: string): Selection {
  return path === undefined ? { ...target } : { ...target, region: path };
}

/** targetedEdit removes stale scopes before assigning the document the user is editing. */
export function targetedEdit(target: LayoutTarget, operation: EditOp): EditOp {
  const scoped = { ...operation };
  delete scoped.screen;
  delete scoped.widget;
  return { ...scoped, ...target };
}


/** insertionTarget preserves a widget's single root while retaining normal screen insertion. */
export function insertionTarget(target: LayoutTarget, layout: Region[], root: string, selected: string | undefined, boxes: RegionBox[]): { into: string; index: number; path: string } | undefined {
  const rows = treeRows(layout);
  const row = rows.find(value => value.region.path === selected);
  const at = insertAt(rows, row, root, layout.length);
  if (target.widget === undefined || layout.length === 0 || at.into !== root) return at;
  const container = [row?.region, layout[0]].find(region => region && !region.widget && !region.inWidget && boxes.some(box => box.path === region.path && box.shown && box.axis !== ""));
  if (!container) return undefined;
  const index = container.children.length;
  return { into: container.path, index, path: `${container.path}.children[${index}]` };
}
