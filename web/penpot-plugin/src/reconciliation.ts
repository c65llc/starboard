// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { ScenePlanError } from "./drawing-plan.js";
import type { PenpotDocumentPlan, PenpotRegionPlan } from "./drawing-plan.js";

type ManagedKind = "page" | "board" | "component" | "region" | "instance";

interface NodeTarget {
  readonly identity: string;
  readonly parentIdentity: string | null;
  readonly documentIdentity: string | null;
  readonly name: string;
}

/** Ordered targets carry the source geometry, never native mutable objects. */
export type PenpotNodeTarget =
  | (NodeTarget & { readonly kind: "page" })
  | (NodeTarget & { readonly kind: "board" | "component"; readonly document: PenpotDocumentPlan })
  | (NodeTarget & { readonly kind: "region" | "instance"; readonly region: PenpotRegionPlan });

/** Complete page/node inventory from the host, including unrelated designer
 * layers and native parents. Identity and ownership come from versioned plugin
 * data; a designer node without this data has both fields null.
 */
export interface ObservedPenpotNode {
  readonly id: string;
  readonly parentId: string | null;
  readonly kind: ManagedKind | "unmanaged";
  readonly identity: string | null;
  readonly documentIdentity: string | null;
}

/** Creating and updating targets is parent-first; removing is child-first. */
export interface PenpotReconciliationPlan {
  readonly upserts: readonly {
    readonly action: "create" | "update";
    readonly target: PenpotNodeTarget;
    readonly nativeId: string | null;
  }[];
  readonly removals: readonly { readonly nativeId: string; readonly identity: string }[];
  readonly retained: readonly { readonly nativeId: string; readonly identity: string; readonly reason: string }[];
}

const maxNodes = 100_000;

function refuse(reason: string): never {
  throw new ScenePlanError(`${reason}. Review the Penpot file's managed layers and preview again.`);
}

// A selected widget definition must exist before a screen or another widget
// creates its instance. Retain the source order among independent documents.
function componentFirst(plans: readonly PenpotDocumentPlan[]): readonly PenpotDocumentPlan[] {
  const widgets = new Map<string, PenpotDocumentPlan>();
  for (const plan of plans) {
    const name = plan.source.widget;
    if (name === "") continue;
    if (widgets.has(name)) refuse("Scene batch repeats a managed widget identity");
    widgets.set(name, plan);
  }
  const visiting = new Set<string>();
  const complete = new Set<string>();
  const ordered: PenpotDocumentPlan[] = [];
  const visit = (document: PenpotDocumentPlan): void => {
    const name = document.source.widget;
    if (complete.has(name)) return;
    if (visiting.has(name)) refuse("Selected scenes contain a widget dependency cycle");
    visiting.add(name);
    // Walk the bounded region tree iteratively so widget dependency recursion
    // is limited by the number of selected documents, not their nesting depth.
    const regions = [...document.regions];
    for (const region of regions) {
      const dependency = widgets.get(region.source.widget);
      if (dependency) visit(dependency);
      for (const child of region.children) regions.push(child);
      if (region.item) regions.push(region.item);
    }
    visiting.delete(name);
    complete.add(name);
    ordered.push(document);
  };
  for (const widget of widgets.values()) visit(widget);
  return [...ordered, ...plans.filter(plan => plan.source.widget === "")];
}

function desiredTargets(plans: readonly PenpotDocumentPlan[]): Map<string, PenpotNodeTarget> {
  const targets = new Map<string, PenpotNodeTarget>();
  const add = (target: PenpotNodeTarget): void => {
    if (targets.has(target.identity)) refuse("Scene batch repeats a managed identity");
    targets.set(target.identity, target);
  };
  const regionTargets = (doc: PenpotDocumentPlan, region: PenpotRegionPlan, parentIdentity: string): void => {
    const isInstance = region.source.widget !== "";
    add({
      identity: region.identity, parentIdentity, documentIdentity: doc.identity,
      name: region.source.name, kind: isInstance ? "instance" : "region", region,
    });
    // The scene schema forbids authored children on widget references.
    // The native component supplies the corresponding instance tree.
    for (const child of region.children) regionTargets(doc, child, region.identity);
    if (region.item) regionTargets(doc, region.item, region.identity);
  };
  for (const document of componentFirst(plans)) {
    const isWidget = document.source.widget !== "";
    const pageName = isWidget ? "Widgets" : document.source.area || "Screens";
    const pageIdentity = JSON.stringify([[isWidget ? "library" : "area", pageName]]);
    if (!targets.has(pageIdentity)) {
      add({ identity: pageIdentity, parentIdentity: null, documentIdentity: null, name: pageName, kind: "page" });
    }
    add({
      identity: document.identity, parentIdentity: pageIdentity, documentIdentity: document.identity,
      name: isWidget ? document.source.widget : `${document.source.title || document.source.screen} (${document.source.formFactor})`,
      kind: isWidget ? "component" : "board", document,
    });
    for (const region of document.regions) regionTargets(document, region, document.identity);
  }
  return targets;
}

interface Inventory {
  byId: Map<string, ObservedPenpotNode>;
  byIdentity: Map<string, ObservedPenpotNode>;
  ordered: ObservedPenpotNode[];
}

function indexInventory(observed: readonly ObservedPenpotNode[]): Inventory {
  if (observed.length > maxNodes) refuse("Penpot inventory exceeds 100,000 nodes");
  const byId = new Map<string, ObservedPenpotNode>();
  const byIdentity = new Map<string, ObservedPenpotNode>();
  for (const node of observed) {
    if (!node.id.trim() || byId.has(node.id)) refuse("Penpot inventory has an empty or repeated native ID");
    byId.set(node.id, node);
    if (node.kind === "unmanaged") {
      if (node.identity !== null || node.documentIdentity !== null) refuse("An unmanaged layer has ambiguous plugin ownership");
      continue;
    }
    if (!node.identity || byIdentity.has(node.identity)) refuse("Penpot inventory has an empty or repeated managed identity");
    if (node.kind === "page" ? node.documentIdentity !== null : !node.documentIdentity) {
      refuse("A managed layer has inconsistent document ownership");
    }
    if ((node.kind === "board" || node.kind === "component") && node.identity !== node.documentIdentity) {
      refuse("A managed document has inconsistent root identity");
    }
    byIdentity.set(node.identity, node);
  }
  const children = new Map<string, ObservedPenpotNode[]>();
  const roots: ObservedPenpotNode[] = [];
  for (const node of observed) {
    if (node.documentIdentity !== null) {
      const owner = byIdentity.get(node.documentIdentity);
      if (!owner || (owner.kind !== "board" && owner.kind !== "component")) refuse("A managed layer's document root is missing");
    }
    if (node.parentId === null) {
      roots.push(node);
      continue;
    }
    if (!byId.has(node.parentId)) refuse("Penpot inventory is missing a native parent");
    const siblings = children.get(node.parentId);
    if (siblings) siblings.push(node);
    else children.set(node.parentId, [node]);
  }
  const ordered = [...roots];
  // Array iteration visits newly appended descendants too, keeping a
  // parent-first traversal without a recursive walk of host data.
  for (const node of ordered) {
    const descendants = children.get(node.id);
    if (descendants) for (const child of descendants) ordered.push(child);
  }
  if (ordered.length !== observed.length) refuse("Penpot inventory contains a parent cycle");
  return { byId, byIdentity, ordered };
}

/**
 * Plan a reviewed in-place drawing update against a complete local inventory.
 * A match requires the plugin's stable identity, kind and document ownership.
 * No unrelated page or unselected document is deleted. A stale managed node
 * containing a designer's layer is retained with an explicit reason.
 * @param plans The validated, selected drawing plans.
 * @param observed A complete host inventory with native parent relationships.
 * @returns Parent-first create/update and child-first, individually reviewable removals.
 * @throws ScenePlanError when identities or native parent relationships are ambiguous.
 */
export function planReconciliation(plans: readonly PenpotDocumentPlan[], observed: readonly ObservedPenpotNode[]): PenpotReconciliationPlan {
  const targets = desiredTargets(plans);
  const selected = new Set(plans.map(document => document.identity));
  const { byId, byIdentity, ordered } = indexInventory(observed);
  const upserts = [...targets.values()].map(target => {
    const existing = byIdentity.get(target.identity);
    if (existing && (existing.kind !== target.kind || existing.documentIdentity !== target.documentIdentity)) {
      refuse("A managed identity would change kind or document ownership");
    }
    return { action: existing ? "update" as const : "create" as const, target, nativeId: existing?.id ?? null };
  });
  const removals: PenpotReconciliationPlan["removals"][number][] = [];
  const retained: PenpotReconciliationPlan["retained"][number][] = [];
  const retainParent = new Set<string>();
  for (const node of ordered.reverse()) {
    const target = node.identity === null ? undefined : targets.get(node.identity);
    const stale = node.identity !== null && node.documentIdentity !== null && selected.has(node.documentIdentity) && !target;
    if (stale) {
      if (!retainParent.has(node.id)) {
        removals.push({ nativeId: node.id, identity: node.identity });
        continue;
      }
      retained.push({ nativeId: node.id, identity: node.identity, reason: "Contains a designer or unselected layer" });
    }

    // A surviving target moving to another parent carries its descendants
    // with it before removals. Otherwise its current parent must survive
    // whenever necessary to preserve a designer or unselected layer.
    if (node.parentId !== null && (!target || target.parentIdentity === byId.get(node.parentId)?.identity)) {
      retainParent.add(node.parentId);
    }
  }
  return { upserts, removals, retained };
}
