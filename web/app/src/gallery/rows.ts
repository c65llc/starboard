// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The gallery's rows: one per configured area, in starboard.yaml's order,
// then one last row for every screen whose area is none or one the config
// lacks, so no screen is ever dropped. Inside a row screens keep registry
// order. The filter is the Screens list's own (screenMatches).

import type { Model, Screen } from "@c65llc/starboard-core";

import { screenMatches } from "../screens/logic.ts";

/** A row of cards: an area's screens, or (named false) those of no configured area. */
export interface GalleryRow {
  area: string;
  named: boolean;
  screens: Screen[];
}

/** galleryRows is model's screens passing query, by area; a row with no screen is left out. */
export function galleryRows(model: Model, query: string): GalleryRow[] {
  const byArea = new Map<string, Screen[]>(model.areas.map((a) => [a, []]));
  const rest: Screen[] = [];
  for (const s of model.screens) {
    if (!screenMatches(s, query)) continue;
    (byArea.get(s.area) ?? rest).push(s);
  }
  const rows: GalleryRow[] = [];
  for (const [area, screens] of byArea) if (screens.length > 0) rows.push({ area, named: true, screens });
  if (rest.length > 0) rows.push({ area: "", named: false, screens: rest });
  return rows;
}
