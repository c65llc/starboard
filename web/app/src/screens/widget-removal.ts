// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Model, Region } from "@c65llc/starboard-core";

function usesWidget(regions: Region[], id: string): boolean {
  return regions.some(region => region.widget === id || usesWidget(region.children, id) || (region.item !== null && usesWidget([region.item], id)));
}
/**
 * widgetRemovalProblem explains why a shared definition must be retained.
 * @param model The current authored shared and variant layouts, without mutation.
 * @param id The exact definition ID to remove.
 * @returns A named refusal and next step, or undefined for an unreferenced local definition.
 * @example widgetRemovalProblem(model, "note-row");
 */
export function widgetRemovalProblem(model: Pick<Model, "screens" | "widgets">, id: string): string | undefined {
  const widget = model.widgets.find(value => value.id === id);
  if (!widget) return `Widget ${id} is unavailable. Reopen the project and choose an existing definition.`;
  if (widget.base) return `Widget ${id} is inherited from ${widget.base}. Change it in that base project and refresh the linked base here.`;
  const owners: string[] = [];
  for (const screen of model.screens) {
    if (usesWidget(screen.layout, id)) owners.push(`screen ${screen.id}`);
    for (const [variation, layout] of Object.entries(screen.layouts)) {
      if (usesWidget(layout, id)) owners.push(`screen ${screen.id} (${variation})`);
    }
  }
  for (const other of model.widgets) if (usesWidget(other.layout, id)) owners.push(`widget ${other.id}`);
  return owners.length ? `Widget ${id} is used by ${owners.join(", ")}. Remove those instances, then retry removing the definition.` : undefined;
}
