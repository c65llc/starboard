// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A flow's body made from a list of steps, for a flow that has none yet:
// the numbered list Walk through follows, and the diagram of the same path,
// so neither has to be typed as Markdown first.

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
  const what = action ? `${action} on ${refOf(step)}` : `${step.region ? "Choose" : "Look at"} ${refOf(step)}`;
  return next && next.screen !== step.screen ? `${what} to open @${next.screen}.` : `${what}.`;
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
