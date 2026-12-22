// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Diagnostic, EditOp, EditResult, Files, Model, Region, StarboardCore, Theme } from "@c65llc/starboard-core";

/** A definition edit introduced errors; no authoring files may be committed. */
export class InvalidWidgetEdit extends Error {
  override name = "InvalidWidgetEdit";

  readonly diagnostics: readonly Diagnostic[];

  constructor(diagnostics: readonly Diagnostic[]) {
    super(diagnostics.map(d => `${d.rule} at ${d.path || d.file}: ${d.message}`).join("; ") + ". Fix the widget properties and try again.");
    this.diagnostics = diagnostics;
  }
}

/** A source-valued property edit introduced errors; authoring files stay unchanged. */
export class InvalidSourceEdit extends Error {
  override name = "InvalidSourceEdit";
  readonly diagnostics: readonly Diagnostic[];

  constructor(diagnostics: readonly Diagnostic[]) {
    super(diagnostics.map(d => `${d.rule} at ${d.path || d.file}: ${d.message}`).join("; ") + ". Fix the edited property and try again.");
    this.diagnostics = diagnostics;
  }
}

/** The app adapter can validate in its authoritative host rather than on page-supplied models. */
export type AuthoringCore = StarboardCore & {
  editValidated: StarboardCore["edit"];
  /** Validate and render a candidate without granting permission to write it. */
  previewWidget(files: Files, ops: EditOp[], widget: string, theme?: Theme): Promise<string>;
};

/** editChanges is what an edit writes: its files, and null for each generated file it leaves obsolete. */
export function editChanges(result: Pick<EditResult, "files" | "removed">): Record<string, string | null> {
  return { ...result.files, ...Object.fromEntries((result.removed ?? []).map((path) => [path, null])) };
}

interface Location { path: string; key: string }

/** Region names survive reordering; nameless template parts retain their owner and slot. */
function locations(model: Model): Location[] {
  const result: Location[] = [];
  const walk = (regions: Region[], prefix: string, scope: string, owner = scope, slot = "layout") => {
    for (const region of regions) {
      const key = JSON.stringify(region.name ? [scope, "region", region.name] : [scope, "anonymous", owner, slot]);
      const path = `${prefix}${region.path}`;
      result.push({ path, key });
      // Entries have no IDs; compare error counts within their owning region.
      region.items.forEach((_item, index) => result.push({ path: `${path}.items[${index}]`, key: JSON.stringify([key, "navigation-item"]) }));
      walk(region.children, prefix, scope, key, "children");
      if (region.item) walk([region.item], prefix, scope, key, "item");
    }
  };
  for (const widget of model.widgets) walk(widget.layout, `widgets.${widget.id}.`, `widget:${widget.id}`);
  for (const screen of model.screens) {
    walk(screen.layout, `screens.${screen.id}.`, `screen:${screen.id}:layout`);
    for (const [formFactor, layout] of Object.entries(screen.layouts)) walk(layout, `screens.${screen.id}.`, `screen:${screen.id}:${formFactor}`);
  }
  return result.sort((a, b) => b.path.length - a.path.length);
}

function identity(d: Diagnostic, source: Location[]): string {
  const region = source.find(location => d.path === location.path || d.path.startsWith(`${location.path}.`));
  // Schema failures can share a path; recovery hints and source positions are not constraints (#96).
  const locationPath = region?.path ?? d.path;
  const primaryConstraint = d.rule === "schema-invalid" ? d.message.replace(/;[\s\S]*$/, "").replace(/ on line \d+/g, "") : "";
  const constraint = locationPath ? primaryConstraint.replaceAll(locationPath, "<source>") : primaryConstraint;
  return JSON.stringify([d.rule, d.file, region?.key ?? "source", region ? d.path.slice(region.path.length) : d.path, constraint]);
}

/** Generated references are repaired separately and must not prevent primary source edits. */
function blocksAuthoring(diagnostic: Diagnostic): boolean {
  return diagnostic.severity === "error" && diagnostic.rule !== "generated-stale";
}

function changesStructure(ops: EditOp[]): boolean {
  return ops.some(op => ["insertRegion", "removeRegion", "moveRegion", "moveRegionTo"].includes(op.op) ||
    (op.op === "set" && ["layout", "layouts", "children", "item", "items"].some(key => op.key === key || op.key?.startsWith(`${key}.`))));
}

/**
 * editWithoutNewWidgetErrors checks widget and source-valued property edits against the same source's lint
 * before returning its canonical files. Existing errors and new warnings remain
 * editable; new errors refuse the whole transaction. No source is mutated.
 * JSON-valued screen edits retain core's existing semantics, including source repair.
 *
 * Call with the queued source snapshot; extension hosts use their own read.
 * Core/lint failures propagate unchanged. InvalidWidgetEdit carries each new
 * error and an actionable message. Dry runs use this same check without writing.
 */
export async function editWithoutNewWidgetErrors(
  core: Pick<StarboardCore, "edit" | "lint" | "model">,
  files: Files,
  ops: EditOp[],
): Promise<EditResult> {
  const result = await core.edit(files, ops);
  const editsWidget = ops.some(op => (op.widget !== undefined && op.widget !== "") || op.op === "addWidget");
  if (!editsWidget && !ops.some(op => op.valueSource !== undefined)) return result;
  const before = await core.lint(files);
  let original: Location[] = [];
  let updated: Location[] = [];
  if (changesStructure(ops) && before.diagnostics.some(d => blocksAuthoring(d) && /\[\d+\]/.test(d.path))) {
    const [previousModel, nextModel] = await Promise.all([core.model(files), core.model({ ...files, ...result.files })]);
    original = locations(previousModel);
    updated = locations(nextModel);
  }
  const remaining = new Map<string, number>();
  for (const d of before.diagnostics) {
    if (!blocksAuthoring(d)) continue;
    const key = identity(d, original);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  const introduced = result.diagnostics.filter(d => {
    if (!blocksAuthoring(d)) return false;
    const key = identity(d, updated);
    const count = remaining.get(key) ?? 0;
    if (count === 0) return true;
    remaining.set(key, count - 1);
    return false;
  });
  if (introduced.length > 0) throw editsWidget ? new InvalidWidgetEdit(introduced) : new InvalidSourceEdit(introduced);
  return result;
}
