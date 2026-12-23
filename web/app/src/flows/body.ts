// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A flow file as the editor holds it: the front matter, edited in fields
// and saved with setFlowMeta; the description, the path and the steps, each
// edited in its own way and saved with an op of its own; and the whole body
// as text, for the Source view, saved with writeFlowBody. These split the
// file as core does (core/edit.go splitFlow), put lint's file lines onto the
// body's lines, and say which edits a save sends.

import type { Diagnostic, EditOp, Flow, FlowPath, Severity } from "@c65llc/starboard-core";

import { findRefs, leadingRef } from "./refs.ts";
import type { RefSyntax } from "./refs.ts";
import { isEmptyStep, stepTexts } from "./steps.ts";
import type { StepText } from "./steps.ts";

export interface FlowParts {
  /** The front matter with its --- lines and the newline after the closing one, or "" when there is none. */
  head: string;
  /** Everything after the front matter: what writeFlowBody takes. */
  body: string;
  /** The file line (1-based) the body's first line is. */
  bodyLine: number;
}

const isDelimiter = (line: string) => line.replace(/[ \t]+$/, "") === "---";

/** splitFlow splits text where core does: front matter only when the first line is --- and another --- closes it. */
export function splitFlow(text: string): FlowParts {
  const src = text.replace(/\r\n/g, "\n").replace(/^\uFEFF/, "");
  const lines = src.split("\n");
  if (isDelimiter(lines[0] ?? "")) {
    for (let i = 1; i < lines.length; i++) {
      if (isDelimiter(lines[i] ?? "")) {
        return { head: `${lines.slice(0, i + 1).join("\n")}\n`, body: lines.slice(i + 1).join("\n"), bodyLine: i + 2 };
      }
    }
  }
  return { head: "", body: src, bodyLine: 1 };
}

/**
 * A finding placed in the body: line is 1-based in the body (where the
 * editor puts it), fileLine the same line in the file (as lint and the CLI
 * number it), from and to are columns.
 */
export interface BodyMark {
  line: number;
  fileLine: number;
  from: number;
  to: number;
  severity: "error" | "warning";
  rule: string;
  message: string;
}

const severityOf = (s: Severity): "error" | "warning" => (s === "error" ? "error" : "warning");

/**
 * bodyMarks keeps file's findings and places those on body lines, over the
 * reference a message starts with when the line holds it, else over the
 * line; the rest (front matter, the whole file) come back as outside.
 */
export function bodyMarks(
  diagnostics: Diagnostic[],
  file: string,
  bodyLine: number,
  body: string,
  syntax: RefSyntax,
): { marks: BodyMark[]; outside: Diagnostic[] } {
  const lines = body.split("\n");
  const marks: BodyMark[] = [];
  const outside: Diagnostic[] = [];
  for (const d of diagnostics) {
    if (d.file !== file) continue;
    if (d.line === undefined || d.line < bodyLine) {
      outside.push(d);
      continue;
    }
    const line = Math.min(d.line - bodyLine + 1, lines.length);
    const text = lines[line - 1] ?? "";
    const ref = leadingRef(d.message, syntax);
    // The reference as the line holds it, whole: not the start of a longer one.
    const at = ref ? findRefs(text, syntax).find((r) => r.text === ref) : undefined;
    const [from, to] = at ? [at.from, at.to] : [0, text.length];
    marks.push({ line, fileLine: line + bodyLine - 1, from, to, severity: severityOf(d.severity), rule: d.rule, message: d.message });
  }
  return { marks, outside };
}

/** A front matter key: one of model.flowKeys. */
export type MetaKey = string;
/** The front matter fields as typed, where they differ from the file; a list is typed as "a, b". */
export type MetaDrafts = Partial<Record<MetaKey, string>>;

/** The keys a flow must set (core's flow parser requires them); an emptied one is not saved. */
export const REQUIRED_KEYS: readonly string[] = ["id", "title", "status", "entry"];
/** The keys whose values are lists. */
export const LIST_KEYS: readonly string[] = ["actors", "platforms"];

/** metaValue is a key's value as the field shows it: a list joined with ", ". */
export function metaValue(flow: Flow, key: MetaKey): string {
  switch (key) {
    case "id":
      return flow.frontMatterId;
    case "title":
      return flow.title;
    case "status":
      return flow.status;
    case "entry":
      return flow.entry;
    case "actors":
      return flow.actors.join(", ");
    case "platforms":
      return flow.platforms.join(", ");
    default:
      return "";
  }
}

/** metaWire is what setFlowMeta sends for a field's text: a list for list keys, null when empty. */
function metaWire(key: MetaKey, text: string): unknown {
  if (LIST_KEYS.includes(key)) {
    const items = text.split(",").map((x) => x.trim()).filter((x) => x !== "");
    return items.length > 0 ? items : null;
  }
  return text.trim() === "" ? null : text.trim();
}

/** The sections as edited, where they differ from the file; one that is absent is as the file has it. */
export interface SectionDrafts {
  description?: string;
  path?: FlowPath;
  steps?: StepText[];
}

/** What a save would send, and what keeps part of it back. */
export interface SavePlan {
  ops: EditOp[];
  /** The required fields left empty. */
  invalid: MetaKey[];
  /** The number of the first step with no words, which holds the steps back; 0 when there is none. */
  emptyStep: number;
}

/** What an earlier save has sent and not yet finished with: a draft put back as the file has it is still a change to that. */
export interface Sending {
  meta: MetaDrafts;
  sections: SectionDrafts;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * saveOps is what a save sends: a setFlowMeta for each field whose draft
 * differs from the flow's (an empty one removes the key, except a required
 * one, which is held back and listed in invalid until it is filled); then
 * a writeFlowBody of body, when the text was edited (not null), or else an
 * op for each section whose draft differs. The two are never sent together:
 * the body is all three sections. The flow is as the last finished save left
 * it, so what a save under way (sending) has a draft of is always sent.
 */
export function saveOps(flow: Flow, body: string | null, drafts: MetaDrafts, sections: SectionDrafts = {}, sending: readonly Sending[] = []): SavePlan {
  const ops: EditOp[] = [];
  const invalid: MetaKey[] = [];
  for (const [key, draft] of Object.entries(drafts)) {
    if (draft === undefined || (draft === metaValue(flow, key) && !sending.some((s) => s.meta[key] !== undefined))) continue;
    const value = metaWire(key, draft);
    if (value === null && REQUIRED_KEYS.includes(key)) {
      invalid.push(key);
      continue;
    }
    ops.push({ op: "setFlowMeta", flow: flow.id, key, value });
  }
  if (body !== null) {
    ops.push({ op: "writeFlowBody", flow: flow.id, value: body });
    return { ops, invalid, emptyStep: 0 };
  }
  const { description, path, steps } = sections;
  const isSending = (key: keyof SectionDrafts) => sending.some((s) => s.sections[key] !== undefined);
  if (description !== undefined && (isSending("description") || description.trim() !== flow.description.trim())) ops.push({ op: "setFlowDescription", flow: flow.id, value: description });
  if (path && (isSending("path") || !same(path, flow.path))) ops.push({ op: "setFlowPath", flow: flow.id, value: path });
  const emptyStep = (steps?.findIndex(isEmptyStep) ?? -1) + 1;
  if (steps && emptyStep === 0 && (isSending("steps") || !same(steps, stepTexts(flow.steps)))) ops.push({ op: "setFlowSteps", flow: flow.id, value: steps });
  return { ops, invalid, emptyStep };
}

/** diff is the one change that turns a into b: the span between their common start and end. */
export function diff(a: string, b: string): { from: number; to: number; insert: string } {
  let start = 0;
  const max = Math.min(a.length, b.length);
  while (start < max && a.charCodeAt(start) === b.charCodeAt(start)) start++;
  let end = 0;
  while (end < max - start && a.charCodeAt(a.length - 1 - end) === b.charCodeAt(b.length - 1 - end)) end++;
  return { from: start, to: a.length - end, insert: b.slice(start, b.length - end) };
}

/**
 * newFlowProblem says what is wrong with a new flow's ID and title, or
 * null when nothing is. pattern is core.model's flowIdPattern, core's own
 * rule for a flow ID, so the form is not restated here.
 */
export function newFlowProblem(f: { id: string; title: string }, flows: Flow[], pattern: string): string | null {
  const id = f.id.trim();
  if (f.title.trim() === "") return "Enter a title.";
  if (id === "") return "Enter an ID, such as add-activity: it names the flow's file.";
  if (!new RegExp(pattern).test(id)) {
    return "An ID is lower-case letters, digits and hyphens, starting with a letter, such as add-activity.";
  }
  if (flows.some((x) => x.id === id)) return `A flow ${id} already exists; choose another ID.`;
  return null;
}
