// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A flow's steps as the steps editor changes them: a list of sentences, each
// with what happens otherwise under it, which setFlowSteps writes as the
// numbered list. Where a step happens is the first reference in its
// sentence, so choosing a place rewrites that reference and nothing else.
// And how the steps and the path are kept together: steps written from a
// path, and the screens the text names that the path does not visit.

import type { FlowPath, FlowStep, FlowStop, Screen } from "@c65llc/starboard-core";

import { addMove, addPlace, linkRegion, placeAt, screenStop, stopKey } from "./path.ts";
import { findRefs } from "./refs.ts";
import type { Ref, RefSyntax } from "./refs.ts";

/** One step as setFlowSteps takes it. */
export interface StepText {
  text: string;
  branches: string[];
}

export const stepTexts = (steps: readonly FlowStep[]): StepText[] => steps.map(({ text, branches }) => ({ text, branches: [...branches] }));

/** Where a step happens: a screen, in one of its states or "", and the region used, or "" for the whole screen. */
export type Where = Pick<Ref, "screen" | "region" | "state">;

export const refText = (where: Where): string => `@${where.screen}${where.region ? `#${where.region}` : ""}${where.state ? `~${where.state}` : ""}`;

/** whereOf is the first reference in a step's sentence, or undefined when it names no screen. */
export const whereOf = (text: string, syntax: RefSyntax): Ref | undefined => findRefs(text, syntax)[0];

/** withWhere is text happening at where: its first reference replaced, or where added to a sentence that had none. */
export function withWhere(text: string, where: Where, syntax: RefSyntax): string {
  const ref = refText(where);
  const now = whereOf(text, syntax);
  if (now) return text.slice(0, now.from) + ref + text.slice(now.to);
  const [, words = "", end = ""] = /^(.*?)([.!?]?)\s*$/s.exec(text) ?? [];
  if (words.trim() === "") return where.region ? `Choose ${ref}.` : `Look at ${ref}.`;
  return `${words} (${ref})${end}`;
}

/** isEmptyStep is a step with no words, which the file cannot hold. */
export const isEmptyStep = (step: StepText): boolean => step.text.trim() === "";

/** A stop as a sentence names it: a reference, or a moment's own words in quotes. */
const named = (stop: FlowStop): string => stopKey(stop);

/** sentence says a move as a step. */
function sentence(from: FlowStop, region: string, to: FlowStop): string {
  const where = from.screen ? refText({ screen: from.screen, region, state: from.state }) : named(from);
  return `${from.screen && region ? "Choose" : "From"} ${where}, which opens ${named(to)}.`;
}

/**
 * stepsFromPath writes the steps of path's main line: from the flow's entry,
 * the first move of each place to somewhere not yet been, until there is
 * none. The other moves of each place are what happens otherwise.
 */
export function stepsFromPath(path: FlowPath, entry: string): StepText[] {
  let place = path.places.find((p) => p.screen === entry && entry !== "") ?? path.places[0];
  const seen = new Set<string>();
  const steps: StepText[] = [];
  while (place) {
    seen.add(stopKey(place));
    const next = place.moves.find((m) => !seen.has(stopKey(m.to)));
    const branches = place.moves
      .filter((m) => m !== next && (m.when !== "" || m.to.moment !== ""))
      .map((m) => `${m.when ? `If ${m.when}, it` : "Otherwise it"} goes to ${named(m.to)}.`);
    if (!next) {
      if (place.screen) steps.push({ text: `Look at ${named(place)}.`, branches });
      break;
    }
    steps.push({ text: sentence(place, next.region, next.to), branches });
    place = placeAt(path, stopKey(next.to));
  }
  return steps;
}

/**
 * nextStep is the step a person most likely adds after steps: on the screen
 * the last step's region leads to when the path or the registry says so,
 * else on the last step's screen, else on the flow's entry.
 */
export function nextStep(steps: readonly StepText[], path: FlowPath, entry: string, screens: ReadonlyMap<string, Screen>, syntax: RefSyntax): StepText {
  const refs = findRefs(steps[steps.length - 1]?.text ?? "", syntax);
  const first = refs[0];
  if (!first) return { text: screens.has(entry) ? `Look at @${entry}.` : "", branches: [] };
  const moves = path.places.filter((p) => p.screen === first.screen).flatMap((p) => p.moves);
  const led = moves.find((m) => m.region === first.region && m.region !== "" && m.to.screen)?.to.screen ?? screens.get(first.screen)?.edges.find((e) => e.region === first.region && first.region !== "")?.to;
  const named = refs[refs.length - 1]?.screen;
  const screen = led ?? named ?? first.screen;
  return { text: `Look at @${screen}.`, branches: [] };
}

/** A screen the text names that the path does not visit, and the one named before it. */
export interface Unvisited {
  screen: string;
  from: string | undefined;
}

/** unvisited lists the registered screens texts name, in order, that path does not visit. */
export function unvisited(texts: readonly string[], path: FlowPath, screens: ReadonlyMap<string, Screen>, syntax: RefSyntax): Unvisited[] {
  const visited = new Set(path.places.map((p) => p.screen));
  const out: Unvisited[] = [];
  let from: string | undefined;
  for (const text of texts) {
    for (const { screen } of findRefs(text, syntax)) {
      if (!screens.has(screen)) continue;
      if (!visited.has(screen)) {
        visited.add(screen);
        out.push({ screen, from });
      }
      from = screen;
    }
  }
  return out;
}

/** visitAll adds missing to path, each with a move from the screen named before it. */
export function visitAll(path: FlowPath, missing: readonly Unvisited[], screens: ReadonlyMap<string, Screen>): FlowPath {
  return missing.reduce((now, { screen, from }) => {
    const to = screenStop(screen);
    const source = now.places.find((p) => p.screen === from && from !== undefined);
    return source ? addMove(now, stopKey(source), to, linkRegion(screens, source, to)) : addPlace(now, to);
  }, path);
}
