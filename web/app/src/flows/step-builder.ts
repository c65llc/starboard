// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A flow's body made from a list of steps, for a flow that has none yet:
// the numbered list Walk through follows, and the diagram of the same path,
// so neither has to be typed as Markdown first.

import { extractDiagramBlock } from "./body.ts";
import { findRefs } from "./refs.ts";
import type { RefSyntax } from "./refs.ts";

/** One step as the builder's row holds it: where it happens, what is used there ("" for the whole screen) and what is done. */
export interface BuiltStep {
  screen: string;
  region: string;
  action: string;
}

/** isUnwritten reports whether body is still what a new flow starts with: nothing, or an empty Steps section. */
export function isUnwritten(body: string): boolean {
  return /^\s*(?:## Steps\s*)?$/.test(body);
}

const refOf = (step: BuiltStep): string => `@${step.screen}${step.region ? `#${step.region}` : ""}`;

function sentence(step: BuiltStep, next: BuiltStep | undefined): string {
  const action = step.action.trim().replace(/[.\s]+$/, "");
  const what = action ? `${action.charAt(0).toUpperCase()}${action.slice(1)} (${refOf(step)})` : `${step.region ? "Choose" : "Look at"} ${refOf(step)}`;
  return next && next.screen !== step.screen ? `${what}, which opens @${next.screen}.` : `${what}.`;
}

/** diagramOf draws the path the steps take between screens, each screen once and each move once. */
function diagramOf(steps: readonly BuiltStep[]): string {
  const ids = new Map<string, string>();
  const drawn = new Set<string>();
  /** A screen is named in full where it first appears, and by its ID after that. */
  const node = (screen: string): string => {
    const known = ids.get(screen);
    if (known) return known;
    const id = `s${ids.size + 1}`;
    ids.set(screen, id);
    return `${id}["@${screen}"]`;
  };
  const lines: string[] = [];
  steps.forEach((step, at) => {
    const next = steps[at + 1];
    if (!next || next.screen === step.screen) return;
    const key = `${refOf(step)}>${next.screen}`;
    if (drawn.has(key)) return;
    drawn.add(key);
    const from = node(step.screen);
    lines.push(`  ${from} -->${step.region ? `|"${refOf(step)}"|` : ""} ${node(next.screen)}`);
  });
  const first = steps[0];
  if (lines.length === 0 && first) lines.push(`  ${node(first.screen)}`);
  return ["```mermaid", "flowchart TD", ...lines, "```"].join("\n");
}

/** builtBody is the body steps make: the diagram, then the numbered list. */
export function builtBody(steps: readonly BuiltStep[]): string {
  const list = steps.map((step, at) => `${at + 1}. ${sentence(step, steps[at + 1])}`);
  return `\n${diagramOf(steps)}\n\n## Steps\n\n${list.join("\n")}\n`;
}

/** One screen the steps go to that the diagram does not show, and the screen the step before it is on. */
export interface Undrawn {
  screen: string;
  from: string | undefined;
}

/** undrawn lists the screens steps names, in order, that the diagram in source does not. */
export function undrawn(steps: readonly { text: string }[], source: string, syntax: RefSyntax): Undrawn[] {
  const drawn = new Set(findRefs(source, syntax).map((ref) => ref.screen));
  const out: Undrawn[] = [];
  let from: string | undefined;
  for (const { text } of steps) {
    for (const { screen } of findRefs(text, syntax)) {
      if (!drawn.has(screen)) {
        drawn.add(screen);
        out.push({ screen, from });
      }
      from = screen;
    }
  }
  return out;
}

/** isFlowchart is whether source is a Mermaid flowchart, the one kind drawMissing's lines are written in, past its front matter, directives and comments. */
export function isFlowchart(source: string): boolean {
  const body = source.replace(/^\s*---\s*\n[\s\S]*?\n\s*---\s*(?:\n|$)/, "").replace(/%%\{[\s\S]*?\}%%/g, "");
  const first = body.split("\n").find((line) => line.trim() !== "" && !line.trim().startsWith("%%"));
  return /^\s*(?:flowchart|graph)(?![\w-])/.test(first ?? "");
}

/**
 * drawMissing adds missing to body's first diagram, each linked from the
 * screen before it, and leaves what the diagram has as it is written. A
 * diagram that is no flowchart is left alone: a node is nothing to it.
 */
export function drawMissing(body: string, missing: readonly Undrawn[], syntax: RefSyntax): string {
  const block = extractDiagramBlock(body);
  if (!block || !isFlowchart(block.source)) return body;
  const ids = new Map<string, string>();
  // Comments, edge labels and loose quotes are taken whole, and so is a node's label, so that no match starts inside one.
  for (const m of block.source.matchAll(/%%.*|\|[^|\n]*\||"[^"]*"|([A-Za-z]\w*(?:-\w+)*)[ \t]*[[({>]+[ \t]*(?:"([^"]*)"|([^"\])}\n]*))/g)) {
    const screen = findRefs(m[2] ?? m[3] ?? "", syntax)[0]?.screen;
    if (screen && m[1] && !ids.has(screen)) ids.set(screen, m[1]);
  }
  const taken = new Set([...block.source.matchAll(/[A-Za-z][\w-]*/g)].map((m) => m[0]));
  const node = (screen: string): string => {
    const known = ids.get(screen);
    if (known) return known;
    let n = 1;
    while (taken.has(`s${n}`)) n++;
    taken.add(`s${n}`);
    ids.set(screen, `s${n}`);
    return `s${n}["@${screen}"]`;
  };
  const added = missing.map(({ screen, from }) => (from === undefined ? `  ${node(screen)}` : `  ${node(from)} --> ${node(screen)}`));
  const lines = body.split("\n");
  const length = block.source === "" ? 0 : block.source.split("\n").length;
  lines.splice(block.openingLine + length, 0, ...added);
  return lines.join("\n");
}
