// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What names a screen, so that renaming or removing it can say what that
// does: the screens that link to it, the flows that reference it, and the
// Gantry rulings that cite it, which Starboard does not edit.

import type { Interaction, Model, Region } from "@c65llc/starboard-core";

export interface ScreenUses {
  /** The other screens with a link to it, by ID. */
  screens: string[];
  /** The widgets with a link to it, by ID. */
  widgets: string[];
  /** The flows that name it, by title. */
  flows: string[];
  /** How many rulings cite it. */
  rulings: number;
}

/** leads reports whether part has a link of its own to screen id: its to, or that of an interaction. */
const leads = (part: { to?: string; on?: Interaction[] }, id: string): boolean => part.to === id || (part.on ?? []).some((interaction) => interaction.to === id);

const linksTo = (region: Region, id: string): boolean =>
  leads(region, id) ||
  region.items.some((item) => leads(item, id)) ||
  Object.values(region.set).some((fields) => leads(fields, id)) ||
  region.children.some((child) => linksTo(child, id)) ||
  (region.item !== null && linksTo(region.item, id));

/** usesOf is what in model names screen id. */
export function usesOf(model: Model, id: string): ScreenUses {
  return {
    screens: model.screens.filter((s) => s.id !== id && s.edges.some((edge) => edge.to === id)).map((s) => s.id),
    widgets: model.widgets.filter((w) => w.layout.some((region) => linksTo(region, id))).map((w) => w.id),
    flows: model.flows.filter((f) => f.screens.includes(id)).map((f) => f.title || f.id),
    rulings: (model.rulings ?? []).filter((r) => r.cites.some((cite) => cite.screen === id)).length,
  };
}

/** rulingsLeft says that Gantry's rulings still name id, or "" when none does. */
export function rulingsLeft(count: number, id: string): string {
  if (count === 0) return "";
  return `${count === 1 ? "1 ruling" : `${count} rulings`} in Gantry still ${count === 1 ? "cites" : "cite"} ${id}: change ${count === 1 ? "it" : "them"} there.`;
}

/** brokenBy lists what removing the screen leaves pointing at nothing, or "" when nothing names it. */
export function brokenBy(uses: ScreenUses): string {
  const some = (names: string[], one: string) => (names.length === 0 ? [] : [`the ${one}${names.length === 1 ? "" : "s"} ${names.join(", ")}`]);
  return [...some(uses.screens, "screen"), ...some(uses.widgets, "widget"), ...some(uses.flows, "flow")].join("; ");
}
