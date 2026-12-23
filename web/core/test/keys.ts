// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Every field of the result types in src/types.ts, as data, for the Go to
// TypeScript drift test in core.test.ts. Each list is a Record over the
// type's keys, so tsc fails when a field is added to or removed from a type
// without this file; the test fails when Go marshals a field the type lacks.

import type { BaseInfo, DesignAxis, DesignInfo, Diagnostic, Flow, InstanceProperties, KindInfo, LintResult, Model, Motion, Region, RegionBox, RenderLayout, RenderResult, SceneDocument, SceneRegion, SceneLayout, ScenePaint, SceneTokenBinding, Screen, ScopeResult, WalkStep, Widget } from "../src/types.ts";

/** fields lists T's keys; `true` marks a field Go always sends, `false` one it may omit (omitempty). */
type Fields<T> = Record<keyof T, boolean>;

export const MODEL: Fields<Model> = {
  screens: true,
  flows: true,
  areas: true,
  idPattern: true,
  refPattern: true,
  flowIdPattern: true,
  flowKeys: true,
  kinds: true,
  presentations: true,
  rulings: false,
  design: false,
  widgets: true,
  base: false,
  styleRoles: true,
  kindInfo: true,
  platforms: true,
  formFactors: true,
  triggers: true,
  actions: true,
};

export const KIND_INFO: Fields<KindInfo> = { kind: true, group: true, groupLabel: true, summary: true, container: true, nav: true };

export const WIDGET: Fields<Widget> = { id: true, title: true, purpose: true, tokens: true, story: false, base: true, layout: true, line: true };

export const BASE_INFO: Fields<BaseInfo> = { name: true, repo: true, commit: true, path: true, vendored: true, digest: true };

export const DESIGN_INFO: Fields<DesignInfo> = { path: true, contract: true, hash: true, axes: true, widgets: true, ok: true };

export const DESIGN_AXIS: Fields<DesignAxis> = { name: true, values: true, base: true };

export const SCREEN: Fields<Screen> = {
  properties: true,
  id: true,
  title: true,
  area: true,
  purpose: true,
  presentation: true,
  status: true,
  platforms: true,
  formFactors: true,
  states: true,
  platformFormFactors: true,
  layout: true,
  layouts: true,
  edges: true,
  files: true,
  line: true,
};

export const REGION: Fields<Region> = {
  name: true,
  kind: true,
  label: true,
  to: true,
  params: false,
  paramsSource: false,
  requires: true,
  status: true,
  platformNote: true,
  in: false,
  on: false,
  transition: false,
  story: false,
  width: true,
  columns: false,
  align: false,
  justify: false,
  padding: false,
  gap: false,
  position: false,
  style: true,
  widget: true,
  inWidget: true,
  instanceProperties: false,
  set: true,
  children: true,
  item: true,
  empty: true,
  items: true,
  path: true,
  line: true,
};

export const INSTANCE_PROPERTIES: Fields<InstanceProperties> = { requires: false, status: false, platformNote: false, story: false, width: false, position: false, in: false, on: false };

export const FLOW: Fields<Flow> = {
  id: true,
  file: true,
  title: true,
  status: true,
  entry: true,
  frontMatterId: true,
  actors: true,
  platforms: true,
  steps: true,
  screens: true,
  hasSections: true,
  description: true,
  path: true,
};

export const LINT: Fields<LintResult> = { diagnostics: true, errors: true, warnings: true, passed: true };

export const DIAGNOSTIC: Fields<Diagnostic> = {
  rule: true,
  severity: true,
  file: true,
  path: true,
  line: false,
  message: true,
  fix: false,
  docs: true,
};

export const WALK_STEP: Fields<WalkStep> = {
  number: true,
  text: true,
  screen: true,
  region: true,
  state: true,
  presentation: true,
  next: true,
  branches: true,
  svg: true,
};

export const REGION_BOX: Fields<RegionBox> = { path: true, x: true, y: true, w: true, h: true, axis: true, shown: true };
export const RENDER_LAYOUT: Fields<RenderLayout> = { svg: true, width: true, height: true, root: true, regions: true, surface: true };
export const RENDER_RESULT: Fields<RenderResult> = { screen: true, formFactor: true, state: false, svg: true, error: true };

export const MOTION: Fields<Motion> = { transitions: true, durations: true, defaults: true, hasReduced: true, problems: true };

export const SCOPE: Fields<ScopeResult> = { content: true, read: true, present: true, walk: true, named: true, optional: false };

/**
 * keysMatch reports how value's keys differ from fields: the keys Go sent
 * that the type lacks, and the always-sent keys missing. Both empty is a match.
 */
export function keysMatch(value: object, fields: Record<string, boolean>): { unknown: string[]; missing: string[] } {
  const got = Object.keys(value);
  return {
    unknown: got.filter((k) => !(k in fields)).sort(),
    missing: Object.keys(fields)
      .filter((k) => fields[k] && !got.includes(k))
      .sort(),
  };
}

export const SCENE_DOCUMENT: Fields<SceneDocument> = {
 modes: true, bindings: true, version: true, screen: true, widget: true, formFactor: true, title: true, area: true, presentation: true,
 width: true, height: true, surface: true, root: true, regions: true,
};
export const SCENE_REGION: Fields<SceneRegion> = {
 bindings: true, name: true, kind: true, label: true, to: true, params: false, requires: true, status: true, platformNote: true,
 path: true, line: true, isCollapsed: true, bounds: true, layout: true, position: false, paint: true, widget: true, set: true,
 children: true, item: true, items: true, empty: true,
};
export const SCENE_LAYOUT: Fields<SceneLayout> = { insets: true, mode: true, wrap: true, clip: true, columns: true, padding: true, gap: true, align: true, justify: true, width: true, note: true };
export const SCENE_PAINT: Fields<ScenePaint> = { surface: true, fill: true, stroke: true, label: true, name: true, font: true, nameFont: true, textSize: true, nameSize: true, radius: true, centered: true, weight: true, dashed: true };
export const SCENE_BINDING: Fields<SceneTokenBinding> = { sources: true, direct: true };

export const SCENE_SET: Fields<SceneRegion["set"][string]> = { label: false, to: false, params: false };
export const SCENE_ITEM: Fields<SceneRegion["items"][number]> = { label: true, to: true, params: false, requires: true, status: true, path: true, line: true };
