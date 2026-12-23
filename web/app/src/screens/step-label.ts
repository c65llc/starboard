// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What an edit is called in the Edit menu ("Undo Insert Region") and in
// History, and which edits in quick succession are one step.

import type { EditOp } from "@c65llc/starboard-core";

const NAMES: Readonly<Record<string, string>> = {
  addFlow: "New Flow",
  addScreen: "New Screen",
  addWidget: "New Widget",
  generate: "Generate Pages",
  insertRegion: "Insert Region",
  migrateFlow: "Convert Flow",
  moveRegion: "Move Region",
  moveRegionTo: "Move Region",
  removeFlow: "Delete Flow",
  removeRegion: "Delete Region",
  removeScreen: "Delete Screen",
  removeWidget: "Delete Widget",
  renameRegion: "Rename Region",
  renameScreen: "Rename Screen",
  setFlowDescription: "Edit Flow",
  setFlowMeta: "Edit Flow",
  setFlowPath: "Edit Flow",
  setFlowSteps: "Edit Steps",
  writeFlowBody: "Edit Flow",
};

/** The edits that name what the others only go with: a new widget's insertion where it was asked for, say. */
const LEADS = new Set(["addScreen", "addWidget", "addFlow", "removeScreen", "removeWidget", "removeFlow", "renameScreen"]);

/** title is a property's key in words: "layouts.web-wide" is "Layouts Web Wide", "maxWidth" is "Max Width". */
function title(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** opsLabel names what ops do, by the one that leads them. */
export function opsLabel(ops: readonly EditOp[]): string {
  const op = ops.find((o) => LEADS.has(o.op)) ?? ops[0];
  if (!op) return "Change";
  if (op.op !== "set") return NAMES[op.op] ?? "Change";
  const isAlone = ops.every((o) => o.op === "set" && o.key === op.key);
  return isAlone && op.key ? `Change ${title(op.key)}` : "Change Properties";
}

/**
 * opsMergeKey is the one plain value ops set, so that nudging it is one step;
 * undefined for any other edit. A list or a mapping, such as a link's
 * parameters, is not one value: adding to it and taking from it are two steps.
 */
export function opsMergeKey(ops: readonly EditOp[]): string | undefined {
  const [op, ...rest] = ops;
  if (!op || rest.length > 0 || op.op !== "set" || !["string", "number", "boolean"].includes(typeof op.value)) return undefined;
  return JSON.stringify([op.widget ?? "", op.screen ?? "", op.path ?? "", op.key ?? ""]);
}
