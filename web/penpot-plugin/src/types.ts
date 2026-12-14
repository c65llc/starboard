// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { SceneDocument, SceneLayout, SceneRegion } from "@c65llc/starboard-core";

/** Schema-v1 input retains optional legacy insets rather than inventing geometry. */
export interface ImportedSceneRegion extends Omit<SceneRegion, "layout" | "children" | "item"> {
  layout: Omit<SceneLayout, "insets"> & Partial<Pick<SceneLayout, "insets">>;
  children: ImportedSceneRegion[];
  item: ImportedSceneRegion | null;
}

/** A public scene-schema document; older valid exports can omit region insets. */
export interface ImportedSceneDocument extends Omit<SceneDocument, "regions"> {
  regions: ImportedSceneRegion[];
}
