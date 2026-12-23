// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen editor's pure logic, kept out of the components so it is
// unit-tested: filtering and grouping the screen list, flattening a layout
// into the region tree's rows, where a keyboard move sends a region, which
// screen and region a lint finding is about, and a layout as the value of
// an Override layout edit. None of it decides anything about the project:
// core does that, and these only shape what core returned for the view.

import type { Diagnostic, Flow, Interaction, Model, Region, Screen, Widget } from "@c65llc/starboard-core";

import { childPath } from "./canvas.ts";

// --- the screen list ------------------------------------------------------

/** A row of the screen list: an area's heading, or one of its screens. */
export type ListRow = { kind: "area"; area: string } | { kind: "screen"; screen: Screen };

/** proposedAnywhere reports whether s is proposed on any of its platforms. */
export function proposedAnywhere(s: Screen): boolean {
  return Object.values(s.status).includes("proposed");
}

/**
 * screenMatches reports whether s passes query: each word must match, where
 * status:<value> matches the screen's status on any platform and any
 * other word is found in its ID or title, ignoring case. A bare status:,
 * its value not yet typed, matches everything.
 */
export function screenMatches(s: Screen, query: string): boolean {
  const words = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w !== "" && w !== "status:");
  return words.every((w) => {
    if (w.startsWith("status:")) return Object.values(s.status).includes(w.slice("status:".length));
    return s.id.toLowerCase().includes(w) || s.title.toLowerCase().includes(w);
  });
}

/** listRows is the screens passing query, grouped by area in the order areas first appear. */
export function listRows(screens: Screen[], query: string): ListRow[] {
  const byArea = new Map<string, Screen[]>();
  for (const s of screens) {
    if (!screenMatches(s, query)) continue;
    const group = byArea.get(s.area);
    if (group) group.push(s);
    else byArea.set(s.area, [s]);
  }
  const rows: ListRow[] = [];
  for (const [area, group] of byArea) {
    rows.push({ kind: "area", area });
    for (const screen of group) rows.push({ kind: "screen", screen });
  }
  return rows;
}

/** The rows a windowed list draws: first..last, end exclusive, with overscan rows either side. */
export function visibleRange(
  scrollTop: number,
  viewport: number,
  rowHeight: number,
  count: number,
  overscan = 8,
): { first: number; last: number } {
  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const last = Math.min(count, Math.ceil((scrollTop + viewport) / rowHeight) + overscan);
  return { first, last: Math.max(first, last) };
}

// --- the region tree ------------------------------------------------------

/** A row of the region tree. siblings is the path of the list the region sits in, or null for a list's item. */
export interface TreeRow {
  region: Region;
  depth: number;
  /** The row of the region holding this one, or -1 at the top level. */
  parent: number;
  /** The position among its siblings, and how many there are; a list's item is 0 of 1. */
  index: number;
  count: number;
  /** Whether moveRegion may move it: every region but a list's item and a part of a widget instance. */
  movable: boolean;
}

/** Filter the outline while preserving matching nodes' ancestor context. */
export function filterTreeRows(rows: TreeRow[], input: string): TreeRow[] {
  const term = input.trim().toLowerCase();
  if (!term) return rows;
  const included = new Set<number>();
  for (const [index, { region }] of rows.entries()) {
    if (![region.name, region.label, region.kind].some(value => value.toLowerCase().includes(term))) continue;
    for (let at = index; at >= 0 && !included.has(at); at = rows[at]?.parent ?? -1) included.add(at);
  }
  const indices = new Map<number, number>();
  const siblings = new Map<number, TreeRow[]>();
  const visible: TreeRow[] = [];
  for (const [index, row] of rows.entries()) {
    if (!included.has(index)) continue;
    indices.set(index, visible.length);
    const parent = indices.get(row.parent) ?? -1;
    const peers = siblings.get(parent) ?? [];
    const next = { ...row, parent, index: peers.length, count: 0, movable: false };
    peers.push(next);
    siblings.set(parent, peers);
    visible.push(next);
  }
  for (const peers of siblings.values()) for (const row of peers) row.count = peers.length;
  return visible;
}

/** treeRows flattens a layout depth first: each region, then its children, then its item. */
export function treeRows(layout: Region[]): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (regions: Region[], depth: number, parent: number) => {
    regions.forEach((region, index) => {
      const at = rows.length;
      rows.push({ region, depth, parent, index, count: regions.length, movable: !region.inWidget });
      walk(region.children, depth + 1, at);
      if (region.item) {
        rows.push({ region: region.item, depth: depth + 1, parent: at, index: 0, count: 1, movable: false });
        walk(region.item.children, depth + 2, rows.length - 1);
      }
    });
  };
  walk(layout, 0, -1);
  return rows;
}

/** siblingPath is the path of the region at index among the same list as path's region. */
export function siblingPath(path: string, index: number): string {
  return path.replace(/\[\d+\]$/, `[${index}]`);
}

/**
 * moveTarget is where Alt+Up (-1) or Alt+Down (+1) sends row: the
 * moveRegion op and the region's path afterwards, or null at either end of
 * its list or for a list's item.
 */
export function moveTarget(row: TreeRow, by: -1 | 1): { index: number; path: string } | null {
  if (!row.movable) return null;
  const index = row.index + by;
  if (index < 0 || index >= row.count) return null;
  return { index, path: siblingPath(row.region.path, index) };
}

/**
 * insertAt is where "+ Region" puts a new region, given the tree's rows,
 * the selected row, the layout's root path ("" for the default layout,
 * layouts.<form factor> for an override) and its length: right after the
 * selected region among its siblings; after the list, when the selection
 * is a list's item (which has no siblings); after the instance, when the
 * selection is a part of a widget instance; at the end with nothing
 * selected. path is the new region's path.
 */
export function insertAt(
  rows: TreeRow[],
  selected: TreeRow | undefined,
  root: string,
  length: number,
): { into: string; index: number; path: string } {
  // Climb out of what cannot have siblings added: a list's item, and every
  // part of a widget instance, to the nearest region that can.
  let after = selected;
  while (after && !after.movable) after = rows[after.parent];
  const parent = after && after.parent >= 0 ? rows[after.parent] : undefined;
  const into = parent ? parent.region.path : root;
  const index = after ? after.index + 1 : length;
  return { into, index, path: childPath(into, root, index) };
}

/** findRegion is the region at path in layout, or null. */
export function findRegion(layout: Region[], path: string): Region | null {
  return treeRows(layout).find((r) => r.region.path === path)?.region ?? null;
}

/** The name the tree and the inspector show: a list's item has none of its own. */
export function regionName(r: Region): string {
  return r.name || "item";
}

/** Why a row's region is not in a state: what to call it, and the states it, or the region that keeps it out, does show in. */
export interface HiddenRow {
  name: string;
  states: readonly string[];
}

/** hiddenRows are rows not drawn in state, by path: those set to show in other states, and all inside them. */
export function hiddenRows(rows: readonly TreeRow[], state: string): Map<string, HiddenRow> {
  const out = new Map<string, HiddenRow>();
  if (state === "") return out;
  for (const { region, parent } of rows) {
    const above = rows[parent];
    const outer = above ? out.get(above.region.path) : undefined;
    const isOut = region.in !== undefined && region.in.length > 0 && !region.in.includes(state);
    if (outer || isOut) out.set(region.path, { name: regionName(region), states: outer?.states ?? region.in ?? [] });
  }
  return out;
}

/** uniqueName is base, or base-2, base-3…, whichever no region of layouts uses. */
export function uniqueName(layouts: Region[][], base: string): string {
  const used = new Set(layouts.flatMap((l) => treeRows(l).map((r) => r.region.name)));
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

// --- layouts as edit values -----------------------------------------------

type Mapping = Record<string, unknown>;

/** widthValue is a width as written in YAML: pixels as a number, a fraction as text. */
function widthValue(width: string): number | string {
  return /^\d+$/.test(width) ? Number(width) : width;
}

/** interactionsValue keeps the authored interaction data without model-only line locations. */
function interactionsValue(interactions: Interaction[]): Mapping[] {
  return interactions.map(interaction => {
    const value: Mapping = { trigger: interaction.trigger };
    for (const key of ["action", "to", "state", "target", "transition"] as const) {
      if (interaction[key]) value[key] = interaction[key];
    }
    return value;
  });
}

/** regionValue is r as the mapping screens.yaml holds, with only the fields it sets. */
export function regionValue(r: Region): Mapping {
  if (r.widget) return instanceValue(r);
  const out: Mapping = {};
  if (r.name) out["region"] = r.name;
  out["kind"] = r.kind;
  for (const key of ["label", "to", "requires", "status", "platformNote", "transition", "story"] as const) {
    if (r[key]) out[key] = r[key];
  }
  for (const key of ["columns", "align", "justify", "padding", "gap"] as const) {
    if (r[key] !== undefined) out[key] = r[key];
  }
  if (r.params && Object.keys(r.params).length > 0) out["params"] = { ...r.params };
  if (r.in?.length) out["in"] = [...r.in];
  if (r.on?.length) out["on"] = interactionsValue(r.on);
  if (r.position !== undefined) out["position"] = { ...r.position };
  if (r.width) out["width"] = widthValue(r.width);
  if (Object.keys(r.style).length > 0) out["style"] = { ...r.style };
  if (r.children.length > 0) out["children"] = r.children.map(regionValue);
  if (r.item) out["item"] = regionValue(r.item);
  if (r.empty) out["empty"] = { label: r.empty.label };
  if (r.items.length > 0) {
    out["items"] = r.items.map((it) => {
      const item: Mapping = { label: it.label };
      if (it.to) item["to"] = it.to;
      if (it.params && Object.keys(it.params).length > 0) item["params"] = { ...it.params };
      if (it.requires) item["requires"] = it.requires;
      if (it.status) item["status"] = it.status;
      if (it.transition) item["transition"] = it.transition;
      if (it.on?.length) item["on"] = interactionsValue(it.on);
      return item;
    });
  }
  return out;
}

/**
 * instanceValue writes the widget declaration and its authored overrides. A
 * copied layout retains the link to the definition and inherits its future
 * changes. Older model fixtures without instanceProperties retain their values.
 */
function instanceValue(r: Region): Mapping {
  const out: Mapping = {};
  if (r.name) out["region"] = r.name;
  out["widget"] = r.widget;
  const properties = r.instanceProperties ?? r;
  for (const key of ["requires", "status", "platformNote", "story"] as const) {
    if (properties[key]) out[key] = properties[key];
  }
  if (properties.width) out["width"] = widthValue(properties.width);
  if (properties.position) out["position"] = { ...properties.position };
  if (properties.in?.length) out["in"] = [...properties.in];
  if (properties.on?.length) out["on"] = interactionsValue(properties.on);
  const names = Object.keys(r.set);
  if (names.length > 0) {
    const set: Mapping = {};
    for (const name of names) {
      const f = r.set[name];
      const m: Mapping = {};
      if (f?.label !== undefined) m["label"] = f.label;
      if (f?.to !== undefined) m["to"] = f.to;
      if (f?.params !== undefined) m["params"] = { ...f.params };
      set[name] = m;
    }
    out["set"] = set;
  }
  return out;
}

/** instanceHint says why an instance's kind, label and link are not edited in place; base names the extended base the widget is from, if any. */
export const instanceHint = (widget: string, base = "") =>
  base
    ? `An instance of widget ${widget}, from base ${base}: its kind, labels and links come from the base, which is read-only here. Change them in the base, or per instance with set.`
    : `An instance of widget ${widget}: its kind, labels and links come from the widget. Change them in the widget, or per instance with set.`;

/** widgetPartHint says why a region inside an instance is read-only; base names the extended base the widget is from, if any. */
export const widgetPartHint = (widget: string, base = "") =>
  base
    ? `Part of an instance of widget ${widget}, from base ${base}. Change the widget in the base.`
    : `Part of an instance of widget ${widget}. Edit the widget to change it.`;

/** layoutValue is a layout as the value of a set of layouts.<form factor>. */
export function layoutValue(layout: Region[]): Mapping[] {
  return layout.map(regionValue);
}

// A source scalar is emitted only from the core's canonical scalar metadata.
// Ordinary identifiers stay plain; ambiguous strings remain JSON-quoted.
class SourceScalar {
  readonly source: string;
  constructor(source: string) { this.source = source; }
}

function yamlString(value: string): string {
  // YAML resolves reserved words as scalar types, so string values must keep quotes.
  return /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/.test(value) && !/^(true|false|null|yes|no|on|off)$/.test(value)
    ? value : JSON.stringify(value);
}

/** yamlSource writes value as one line of YAML, plain where its text reads back as the same string. */
export function yamlSource(value: unknown): string {
  if (value instanceof SourceScalar) return value.source;
  if (Array.isArray(value)) return `[${value.map(yamlSource).join(", ")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value).map(([key, item]) => `${yamlString(key)}: ${yamlSource(item)}`).join(", ")}}`;
  }
  return typeof value === "string" ? yamlString(value) : JSON.stringify(value) ?? "null";
}

function parameterSourceValues(params: Record<string, string>, sources?: Record<string, string>): Mapping {
  return Object.fromEntries(Object.entries(params).map(([key, value]) => {
    const source = sources && Object.hasOwn(sources, key) ? sources[key] : undefined;
    return [key, source === undefined ? value : new SourceScalar(source)];
  }));
}

function sourceRegionValue(region: Region): Mapping {
  const value = regionValue(region);
  if (region.widget) {
    const overrides = value["set"] as Record<string, Mapping> | undefined;
    for (const [name, fields] of Object.entries(region.set)) {
      if (overrides?.[name] && fields.params !== undefined) overrides[name]["params"] = parameterSourceValues(fields.params, fields.paramsSource);
    }
  } else {
    if (region.params && Object.keys(region.params).length > 0) value["params"] = parameterSourceValues(region.params, region.paramsSource);
    if (region.children.length > 0) value["children"] = region.children.map(sourceRegionValue);
    if (region.item) value["item"] = sourceRegionValue(region.item);
    const items = value["items"] as Mapping[] | undefined;
    region.items.forEach((item, index) => {
      if (items?.[index] && item.params && Object.keys(item.params).length > 0) items[index]["params"] = parameterSourceValues(item.params, item.paramsSource);
    });
  }
  return value;
}

/** regionPropertySource serializes one structured field without losing parameter scalars. */
export function regionPropertySource(region: Region, key: string): string {
  const value = sourceRegionValue(region)[key];
  return value === undefined ? "" : yamlSource(value);
}

/** navItemsSource is region's navigation entries as change leaves them, as source that keeps each entry's parameter types. */
export function navItemsSource(region: Region, change: (items: unknown[]) => unknown[]): string {
  const items = sourceRegionValue(region)["items"];
  const next = change(Array.isArray(items) ? items : []);
  return next.length > 0 ? yamlSource(next) : "null";
}

/**
 * layoutSourceValue serializes a copied layout for EditOp.valueSource. Canonical
 * parameter literals retain scalar types and large integers; models without
 * scalar metadata retain the existing string behavior. The input is unchanged.
 * The receiving core validates the YAML and edit before any write.
 */
export function layoutSourceValue(layout: Region[]): string {
  return yamlSource(layout.map(sourceRegionValue));
}

// --- references -----------------------------------------------------------

/**
 * flowsUsing is the flows that name screen id, in file order: by entry or
 * any reference (core's flow.screens), the CLI catalog's "Used in flows".
 */
export function flowsUsing(flows: Flow[], id: string): Flow[] {
  return flows.filter((f) => f.screens.includes(id));
}

/** navigatesTo is the screens s's default layout leads to, each once, in order. */
export function navigatesTo(s: Screen): string[] {
  return [...new Set(s.edges.map((e) => e.to))];
}

// --- lint findings --------------------------------------------------------

/** Where a finding points: a screen and maybe a region path below it, a flow, the registry's source, or nowhere in particular. */
export type Target =
  | { kind: "screen"; screen: string; region?: string; formFactor?: string; field?: string }
  | { kind: "widget"; widget: string; region?: string; field?: string }
  | { kind: "flow"; flow: string }
  | { kind: "source"; line?: number }
  | { kind: "none" };

/** The inspector's field for each property a finding's path may end in. */
const FIELDS: Readonly<Record<string, string>> = {
  title: "Title", purpose: "Purpose", presentation: "Presentation", region: "Name", kind: "Kind", label: "Label", widget: "Widget",
  to: "Navigates to", story: "Region story", requires: "Requires capability", transition: "Transition", width: "Width", tokens: "Token widget",
};
/** The field a rule is about where its path stops at the screen or region. */
const RULE_FIELDS: Readonly<Record<string, string>> = { "duplicate-region": "Name", "transition-token-missing": "Transition", "missing-purpose": "Purpose" };

/** fieldOf is the label of the inspector's field d is about, or undefined when it is about no one field. */
export function fieldOf(d: Pick<Diagnostic, "path" | "rule">): string | undefined {
  const last = d.path.slice(d.path.lastIndexOf(".") + 1);
  return RULE_FIELDS[d.rule] ?? (Object.hasOwn(FIELDS, last) ? FIELDS[last] : undefined);
}

/**
 * targetOf is what clicking d selects. A finding on screens.yaml whose path
 * is screens.<id>[.<region path>[.<field>]] selects that screen, and the
 * deepest region its path names; one on a flow file opens that flow. Any
 * other finding on registry, the path of screens.yaml (a syntax error, a
 * screen no longer there), opens its source.
 */
export function targetOf(d: Diagnostic, screens: Screen[], flows: Flow[], registry?: string, widgets: Widget[] = []): Target {
  const flow = flows.find((f) => f.file === d.file);
  if (flow) return { kind: "flow", flow: flow.id };
  const field = fieldOf(d);
  const at = field === undefined ? {} : { field };
  const found = screenTarget(d, screens);
  if (found) return { ...found, ...at };
  const widget = widgets.find(value => d.path === `widgets.${value.id}` || d.path.startsWith(`widgets.${value.id}.`));
  if (widget) {
    const below = d.path.slice(`widgets.${widget.id}.`.length);
    const region = treeRows(widget.layout).filter(row => below === row.region.path || below.startsWith(`${row.region.path}.`)).sort((a, b) => b.region.path.length - a.region.path.length)[0]?.region.path;
    return region === undefined ? { kind: "widget", widget: widget.id, ...at } : { kind: "widget", widget: widget.id, region, ...at };
  }
  if (registry !== undefined && d.file === registry) return d.line ? { kind: "source", line: d.line } : { kind: "source" };
  return { kind: "none" };
}

function screenTarget(d: Diagnostic, screens: Screen[]): (Target & { kind: "screen" }) | undefined {
  if (!d.path.startsWith("screens.")) return undefined;
  const rest = d.path.slice("screens.".length);
  // IDs hold dots, so take the longest ID the path starts with.
  const screen = screens
    .filter((s) => rest === s.id || rest.startsWith(`${s.id}.`))
    .sort((a, b) => b.id.length - a.id.length)[0];
  if (!screen) return undefined;
  const below = rest.slice(screen.id.length + 1);
  const trees: [string | undefined, Region[]][] = [
    [undefined, screen.layout],
    ...Object.entries(screen.layouts).map(([ff, l]): [string, Region[]] => [ff, l]),
  ];
  let best: { path: string; formFactor: string | undefined } | undefined;
  for (const [formFactor, layout] of trees) {
    for (const row of treeRows(layout)) {
      const p = row.region.path;
      const covers = below === p || below.startsWith(`${p}.`) || below.startsWith(`${p}[`);
      if (covers && (!best || p.length > best.path.length)) best = { path: p, formFactor };
    }
  }
  if (!best) return { kind: "screen", screen: screen.id };
  const target: Target & { kind: "screen" } = { kind: "screen", screen: screen.id, region: best.path };
  if (best.formFactor) target.formFactor = best.formFactor;
  return target;
}

/**
 * placeTarget is the form factor to show for a finding on screen s, and
 * the region to select there: the finding's own form factor (an
 * override's region), else the first form factor drawing the default
 * layout. When every form factor overrides the default layout, a region in
 * it is drawn nowhere, so only the screen is selected, on current.
 */
export function placeTarget(
  s: Screen,
  current: string,
  target: Extract<Target, { kind: "screen" }>,
): { formFactor: string; region?: string } {
  if (target.formFactor) {
    return target.region === undefined ? { formFactor: target.formFactor } : { formFactor: target.formFactor, region: target.region };
  }
  const plain = s.formFactors.find((f) => !(f in s.layouts));
  if (!plain) return { formFactor: current };
  return target.region === undefined ? { formFactor: plain } : { formFactor: plain, region: target.region };
}

/** What a screen on no platform shows in place of its wireframe: the Screens view and the gallery. */
export const NO_FORM_FACTOR = "This screen is on no platform, so it has no form factor to draw.";

/** brokenRegistry is the error that keeps the registry at path from loading, if one does. */
export function brokenRegistry(model: Model | null, diagnostics: Diagnostic[], path: string): Diagnostic | undefined {
  if (model && model.screens.length > 0) return undefined;
  return diagnostics.find((d) => d.file === path && d.severity === "error");
}

/** screensWithErrors is the IDs of the screens an error-level finding is about: the list's and the gallery's error marker. */
export function screensWithErrors(diagnostics: Diagnostic[], screens: Screen[]): Set<string> {
  const out = new Set<string>();
  for (const d of diagnostics) {
    if (d.severity !== "error") continue;
    const t = targetOf(d, screens, []);
    if (t.kind === "screen") out.add(t.screen);
  }
  return out;
}

/** fixable counts the findings core.fix clears: those that carry a fix. */
export function fixable(diagnostics: Diagnostic[]): number {
  return diagnostics.filter((d) => d.fix).length;
}

// --- a new screen -----------------------------------------------------------

/**
 * newScreenProblem says what is wrong with a new screen's ID and title, or
 * null when nothing is. pattern is core.model's idPattern, the registry's
 * own rule, so the form is not restated here.
 */
export function newScreenProblem(s: { id: string; title: string }, screens: Screen[], pattern: string): string | null {
  const id = s.id.trim();
  if (s.title.trim() === "") return "Enter a title.";
  if (id === "") return "Enter an ID, such as trip.timeline.";
  if (!new RegExp(pattern).test(id)) {
    return `${id} is not a screen ID. Use lower-case words joined with dots or hyphens, such as trip.timeline.`;
  }
  if (screens.some((x) => x.id === id)) return `A screen ${id} already exists; choose another ID.`;
  return null;
}
