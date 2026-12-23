// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What the inspector's controls read from a screen's or region's properties
// as written, and the values they write back.

import type { Interaction, InteractionAction, Region, Screen } from "@c65llc/starboard-core";
import { without } from "../without.ts";

type Written = Record<string, unknown>;

const isRecord = (value: unknown): value is Written => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";

/** textOf is property key of screen as written, or "". */
export function textOf(screen: Screen, key: string): string {
  const value = screen.properties?.[key];
  return isText(value) ? value : "";
}

/** listOf is a list property as written, or undefined when the screen does not set it. */
export function listOf(screen: Screen, key: string): string[] | undefined {
  const value = screen.properties?.[key];
  return Array.isArray(value) ? value.filter(isText) : undefined;
}

/** mapOf is a property keyed by platform or form factor as written, or {}. */
export function mapOf(screen: Screen, key: string): Written {
  const value = screen.properties?.[key];
  return isRecord(value) ? value : {};
}

/** withKey is map with key set to value, or without it when value is empty; null when that leaves nothing. */
export function withKey(map: Written, key: string, value: string | string[]): Written | null {
  const next = Object.fromEntries(Object.entries(map).filter(([k]) => k !== key));
  if (value.length > 0) next[key] = value;
  return Object.keys(next).length > 0 ? next : null;
}

/** What comp says when the design is still to come: of the whole screen only, never of one form factor. */
const PENDING = "pending";

/** compOn is the comp path screen writes for form factor formFactor, or null when it is a design tool's, which has more than a path. */
export function compOn(screen: Screen, formFactor: string): string | null {
  const value = screen.properties?.["comp"];
  if (value === PENDING) return "";
  if (isText(value)) return value;
  const own = isRecord(value) ? value[formFactor] : undefined;
  return own === undefined ? "" : isText(own) ? own : null;
}

/** compWith is the comp property with formFactor's path changed. One path for every form factor becomes one each. */
export function compWith(screen: Screen, formFactor: string, path: string): unknown {
  const value = screen.properties?.["comp"];
  if (isText(value) && screen.formFactors.length <= 1) return path === "" ? null : path;
  const map = value === PENDING ? {} : isText(value) ? Object.fromEntries(screen.formFactors.map((name) => [name, value])) : isRecord(value) ? value : {};
  return withKey(map, formFactor, path);
}

/** splitTrigger is a trigger's kind and argument: "key:escape" is ["key", "escape"], "tap" is ["tap", ""]. */
export function splitTrigger(trigger: string): [kind: string, argument: string] {
  const at = trigger.indexOf(":");
  return at < 0 ? [trigger, ""] : [trigger.slice(0, at), trigger.slice(at + 1)];
}

/** An interaction as the inspector edits it: what the file holds, without its line. */
export type InteractionRow = Omit<Interaction, "line">;

/** missingFrom says what row still needs before it can be saved, or undefined when nothing. */
export function missingFrom(row: InteractionRow, actions: readonly InteractionAction[]): string | undefined {
  const [kind, argument] = splitTrigger(row.trigger);
  if (kind === "key" && !/^[a-z0-9]+(\+[a-z0-9]+)*$/.test(argument)) return "Enter the key, such as escape or cmd+k.";
  if (kind === "after" && !/^([0-9]+(\.[0-9]+)?(ms|s)|[a-z][a-z0-9.-]*)$/.test(argument)) return "Enter the delay, such as 500ms, 4s or a duration token's name.";
  switch (actions.find((a) => a.action === row.action)?.needs) {
    case "to":
      return row.to ? undefined : "Choose the screen it leads to.";
    case "state":
      return row.state ? undefined : "Choose the state it changes to.";
    case "target":
      return row.target ? undefined : "Choose the region it acts on.";
  }
  return undefined;
}

/** withAction is row doing action instead, keeping only the fields the new action takes. */
export function withAction(row: InteractionRow, action: string, actions: readonly InteractionAction[]): InteractionRow {
  const needsOf = (name: string) => actions.find((a) => a.action === name)?.needs ?? "";
  const needs = needsOf(action);
  const isSame = needs === needsOf(row.action);
  const next: InteractionRow = { trigger: row.trigger, action };
  if (needs === "to" && isSame && row.to) next.to = row.to;
  if (needs === "to" && isSame && row.state) next.state = row.state;
  if (needs === "state" && isSame && row.state) next.state = row.state;
  if (needs === "target" && isSame && row.target) next.target = row.target;
  if (row.transition) next.transition = row.transition;
  return next;
}

/** interactionsWritten are the interactions region sets itself: an instance's own, without its definition's. */
export function interactionsWritten(region: Region): InteractionRow[] {
  const on = region.widget ? (region.instanceProperties ? region.instanceProperties.on : region.on) : region.on;
  return (on ?? []).map((row) => without(row, "line"));
}

const TOKEN = "@token:";

/** tokenName is a transition as the inspector shows it: the token's name alone. */
export function tokenName(reference: string | undefined): string {
  return reference?.startsWith(TOKEN) ? reference.slice(TOKEN.length) : reference ?? "";
}

/** tokenReference is the token named text as screens.yaml writes it, or null when text is empty. */
export function tokenReference(text: string): string | null {
  return text === "" ? null : text.startsWith(TOKEN) ? text : TOKEN + text;
}

/** tokenProblem says why text is not a token's name, or undefined when it is one. */
export function tokenProblem(text: string): string | undefined {
  return text === "" || /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(tokenName(text)) ? undefined : "Enter a token's name, such as sheet-enter.";
}

/** transitionProblem says why text cannot be a transition, given the names the design system has (none while they are not known). */
export function transitionProblem(text: string, known: readonly string[]): string | undefined {
  const name = tokenName(text);
  return tokenProblem(text) ?? (name === "" || known.length === 0 || known.includes(name) ? undefined : `The design system has no transition called ${name}.`);
}

/** stateProblem says why text is not a state's name, or undefined when it is one. */
export function stateProblem(text: string): string | undefined {
  return /^[a-z][a-z0-9-]*$/.test(text) ? undefined : "Use lowercase letters, digits and hyphens, starting with a letter, such as read-only.";
}

/** widthWritten reads a width as screens.yaml takes it: whole pixels or a fraction; undefined when it is neither. */
export function widthWritten(text: string): number | string | null | undefined {
  if (text === "") return null;
  if (/^[1-9]\d*$/.test(text) && Number.isSafeInteger(Number(text))) return Number(text);
  return /^[1-9]\d*\/[1-9]\d*$/.test(text) ? text : undefined;
}

/** regionsIn is every region of layout, each before those inside it. */
export function regionsIn(layout: readonly Region[]): Region[] {
  return layout.flatMap((region) => [region, ...regionsIn(region.children), ...(region.item ? regionsIn([region.item]) : [])]);
}

/**
 * regionIdentity says which of layout's regions region is, however the others
 * are moved: by its name when no other has it, else by its place in the
 * layout as it now stands, which any insertion, removal or move changes.
 */
export function regionIdentity(layout: readonly Region[], region: Region): string {
  const all = regionsIn(layout);
  // The place of the layout itself: a layout for one form factor repeats the default one's names.
  const root = region.path.slice(0, region.path.indexOf("["));
  if (region.name && all.filter((each) => each.name === region.name).length === 1) return `${root}#${region.name}`;
  return `${region.path}@${all.map((each) => `${each.path} ${each.kind} ${each.name} ${each.label}`).join("|")}`;
}

/** namedRegions is every region name in layout, each once, in order; a region inside a widget's instance is not the screen's to name. */
export function namedRegions(layout: readonly Region[]): string[] {
  const names = new Set<string>();
  const walk = (region: Region) => {
    if (region.inWidget) return;
    if (region.name) names.add(region.name);
    region.children.forEach(walk);
    if (region.item) walk(region.item);
  };
  layout.forEach(walk);
  return [...names];
}
