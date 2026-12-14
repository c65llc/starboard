// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { RegionBox } from "@c65llc/starboard-core";
import { parseSceneInput } from "./input.js";
import type { ImportedSceneDocument, ImportedSceneRegion } from "./types.js";

/** A validated drawing cannot be reconciled safely; the message names recovery. */
export class ScenePlanError extends Error {
  override name = "ScenePlanError";
}

/** Penpot layout intent with renderer-resolved content offsets, including captions. */
export interface PenpotLayoutPlan {
  kind: "none" | "flex" | "grid";
  direction: "column" | "row" | null;
  columns: number;
  padding: ImportedSceneRegion["layout"]["insets"] | null;
  intent: ImportedSceneRegion["layout"];
}

/** An authored region with parent-relative renderer geometry and stable identity. */
export interface PenpotRegionPlan {
  identity: string;
  bounds: { x: number; y: number; width: number; height: number };
  rendererBounds: RegionBox;
  isVisible: boolean;
  isAbsolute: boolean;
  layout: PenpotLayoutPlan;
  source: Omit<ImportedSceneRegion, "bounds" | "layout" | "children" | "item">;
  children: PenpotRegionPlan[];
  item: PenpotRegionPlan | null;
}

/** One screen variant or library widget; area/root/paint/modes retain original data. */
export interface PenpotDocumentPlan {
  identity: string;
  source: Omit<ImportedSceneDocument, "regions">;
  regions: PenpotRegionPlan[];
}

function planLayout(intent: ImportedSceneRegion["layout"]): PenpotLayoutPlan {
  const mode = intent.mode;
  if (mode !== "none" && !intent.insets) {
    throw new ScenePlanError("Scene container insets are missing. Re-export with the current Starboard CLI and retry.");
  }
  return {
    kind: mode === "grid" ? "grid" : mode === "none" ? "none" : "flex",
    direction: mode === "vertical" ? "column" : mode === "horizontal" ? "row" : null,
    // The renderer's unset grid column count is two (registry.DefaultColumns).
    columns: mode === "grid" ? intent.columns || 2 : 0,
    padding: intent.insets ?? null,
    intent,
  };
}

/**
 * Validate exported JSON and plan ordered Penpot documents without host operations.
 * @param text One scene or the CLI scene array; the existing input limits apply.
 * @returns Newly owned plans with stable named identities and exact resolved geometry.
 * @throws SceneInputError for invalid input, preserving the original JSON syntax cause.
 * @throws ScenePlanError for ambiguous names, missing insets or coordinate overflow.
 * @example const plans = planSceneInput(await file.text())
 */
export function planSceneInput(text: string): PenpotDocumentPlan[] {
  return parseSceneInput(text).map(scene => {
    const identityParts = scene.widget ? [["widget", scene.widget]] : [["screen", scene.screen], ["formFactor", scene.formFactor]];
    const identities = new Set<string>();
    const planRegion = (
      region: ImportedSceneRegion,
      parent: RegionBox,
      isParentVisible: boolean,
      ancestry: string[][],
      hasParentLayout: boolean,
      role: string,
    ): PenpotRegionPlan => {
      const parts = [...ancestry, [role, region.name]];
      const identity = JSON.stringify(parts);
      if (identities.has(identity)) {
        throw new ScenePlanError("Scene repeats a named region identity. Rename sibling regions and export again.");
      }
      identities.add(identity);
      const { bounds, layout, children, item, ...source } = region;
      const relativeBounds = { x: bounds.x - parent.x, y: bounds.y - parent.y, width: bounds.w, height: bounds.h };
      if (!Number.isFinite(relativeBounds.x) || !Number.isFinite(relativeBounds.y)) {
        throw new ScenePlanError("Relative scene coordinates exceed the finite numeric range. Re-export a smaller scene and retry.");
      }
      const isVisible = isParentVisible && bounds.shown;
      const canShowChildren = isVisible && !source.isCollapsed;
      return {
        identity,
        bounds: relativeBounds,
        rendererBounds: bounds,
        isVisible,
        isAbsolute: !hasParentLayout || source.position !== undefined,
        layout: planLayout(layout),
        source,
        children: children.map(child => planRegion(child, bounds, canShowChildren, parts, layout.mode !== "none", "region")),
        item: item ? planRegion(item, bounds, canShowChildren, parts, layout.mode !== "none", "item") : null,
      };
    };
    const { regions, ...source } = scene;
    return {
      identity: JSON.stringify(identityParts),
      source,
      regions: regions.map(region => planRegion(region, source.root, source.root.shown, identityParts, false, "region")),
    };
  });
}
