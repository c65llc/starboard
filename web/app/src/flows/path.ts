// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Where a flow goes, as the canvas changes it: every function here takes the
// path core read (model.flows[].path) and returns a new one, which
// setFlowPath writes. The path's text is core's alone (internal/flows
// path.go): nothing here reads or writes it.
//
// A stop has a key, one string to find a place by, as two objects for the
// same screen are not equal. A path holds each stop once, as a place; the
// ones a move only points at are places too, with no moves of their own.

import type { FlowMove, FlowPath, FlowPlace, FlowStop, Screen } from "@c65llc/starboard-core";

import { regionLabels } from "./refs.ts";

export const screenStop = (screen: string, state = ""): FlowStop => ({ screen, state, moment: "" });
export const momentStop = (moment: string): FlowStop => ({ screen: "", state: "", moment });

/** stopKey names a stop: two stops with one key are the same place. */
export function stopKey(stop: FlowStop): string {
  return stop.moment !== "" ? `"${stop.moment}"` : `@${stop.screen}${stop.state ? `~${stop.state}` : ""}`;
}

/** bare is stop and nothing else of what it was read from, such as a place's moves: core refuses a key a stop does not have. */
const bare = ({ screen, state, moment }: FlowStop): FlowStop => ({ screen, state, moment });

/** What is selected on the canvas: a place, or one of its moves by its place in the list. */
export interface FlowSelection {
  key: string;
  move?: number;
}

export function placeAt(path: FlowPath, key: string): FlowPlace | undefined {
  return path.places.find((p) => stopKey(p) === key);
}

const newPlace = (stop: FlowStop): FlowPlace => ({ ...bare(stop), moves: [], comments: [], note: "", line: 0 });
const newMove = (to: FlowStop, region = "", when = ""): FlowMove => ({ region, to: bare(to), when, comments: [], note: "", line: 0 });

/** withMoves is path with the moves of the place at key replaced by what change makes of them. */
function withMoves(path: FlowPath, key: string, change: (moves: FlowMove[]) => FlowMove[]): FlowPath {
  return { ...path, places: path.places.map((p) => (stopKey(p) === key ? { ...p, moves: change(p.moves) } : p)) };
}

/** addPlace adds stop at the end, unless the path has it. */
export function addPlace(path: FlowPath, stop: FlowStop): FlowPath {
  return placeAt(path, stopKey(stop)) ? path : { ...path, places: [...path.places, newPlace(stop)] };
}

/** linkRegion is the region of from that the registry says leads to screen to, or "". */
export function linkRegion(screens: ReadonlyMap<string, Screen>, from: FlowStop, to: FlowStop): string {
  if (!from.screen || !to.screen) return "";
  return screens.get(from.screen)?.edges.find((e) => e.to === to.screen && e.region !== "")?.region ?? "";
}

/** addMove adds a move from the place at key to stop to, adding to when the path does not have it. */
export function addMove(path: FlowPath, key: string, to: FlowStop, region = ""): FlowPath {
  if (!placeAt(path, key)) return path;
  return withMoves(addPlace(path, to), key, (moves) => [...moves, newMove(to, region)]);
}

/** setMove changes one move's region, end or condition. */
export function setMove(path: FlowPath, at: { key: string; move: number }, fields: Partial<Pick<FlowMove, "region" | "to" | "when">>): FlowPath {
  const next = fields.to ? addPlace(path, fields.to) : path;
  const set = fields.to ? { ...fields, to: bare(fields.to) } : fields;
  return withMoves(next, at.key, (moves) => moves.map((m, i) => (i === at.move ? { ...m, ...set } : m)));
}

/** removeMove takes one move away; the place it led to stays, for the reader to use or remove. */
export function removeMove(path: FlowPath, at: { key: string; move: number }): FlowPath {
  return withMoves(path, at.key, (moves) => moves.filter((_, i) => i !== at.move));
}

/**
 * removePlace takes the place at key away with every move to it. When one
 * move leads on from it, a move that led to it goes on to there instead, so
 * taking a screen out of the middle of a flow does not break the flow in two.
 */
export function removePlace(path: FlowPath, key: string): FlowPath {
  const gone = placeAt(path, key);
  if (!gone) return path;
  const on = gone.moves.length === 1 ? gone.moves[0]?.to : undefined;
  const heir = on && stopKey(on) !== key ? on : undefined;
  return {
    ...path,
    places: path.places
      .filter((p) => p !== gone)
      .map((p) => ({
        ...p,
        moves: p.moves.flatMap((m) => {
          if (stopKey(m.to) !== key) return [m];
          const isKnown = heir && (stopKey(p) === stopKey(heir) || p.moves.some((other) => stopKey(other.to) === stopKey(heir)));
          return heir && !isKnown ? [{ ...m, to: bare(heir) }] : [];
        }),
      })),
  };
}

/** canInsert says whether stop can go into the move at: not when it is one of the move's own ends. */
export function canInsert(path: FlowPath, at: { key: string; move: number }, stop: FlowStop): boolean {
  const to = placeAt(path, at.key)?.moves[at.move]?.to;
  const key = stopKey(stop);
  return to !== undefined && key !== at.key && key !== stopKey(to);
}

/** insertPlace puts stop between the two ends of the move at: the move leads to stop, and stop on to where the move led. */
export function insertPlace(path: FlowPath, at: { key: string; move: number }, stop: FlowStop, screens: ReadonlyMap<string, Screen>): FlowPath {
  const move = placeAt(path, at.key)?.moves[at.move];
  if (!move || !canInsert(path, at, stop)) return path;
  const next = setMove(path, at, { to: stop });
  const own = placeAt(next, stopKey(stop));
  if (own?.moves.some((m) => stopKey(m.to) === stopKey(move.to))) return next;
  return addMove(next, stopKey(stop), move.to, linkRegion(screens, stop, move.to));
}

/** moved is list with the item at from moved to to. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

/** shiftMove moves one move up (-1) or down (1) its place's list. */
export function shiftMove(path: FlowPath, at: { key: string; move: number }, by: 1 | -1): FlowPath {
  const count = placeAt(path, at.key)?.moves.length ?? 0;
  const to = at.move + by;
  return to < 0 || to >= count ? path : withMoves(path, at.key, (moves) => moved(moves, at.move, to));
}

/**
 * orderPlaces puts the places in the order keys lists them, leaving the
 * others where they are, and each place's moves to them in that order too:
 * the layout stacks a column by both, so this is what dragging a card past
 * its neighbour changes.
 */
export function orderPlaces(path: FlowPath, keys: readonly string[]): FlowPath {
  const rank = new Map(keys.map((key, i) => [key, i]));
  /** sorted reorders only the items rank knows, in the slots they already have. */
  const sorted = <T>(items: readonly T[], keyOf: (item: T) => string): T[] => {
    const known = items.filter((x) => rank.has(keyOf(x))).sort((a, b) => (rank.get(keyOf(a)) ?? 0) - (rank.get(keyOf(b)) ?? 0));
    let next = 0;
    return items.map((x) => (rank.has(keyOf(x)) ? (known[next++] as T) : x));
  };
  return { ...path, places: sorted(path.places, stopKey).map((p) => ({ ...p, moves: sorted(p.moves, (m) => stopKey(m.to)) })) };
}

/** replaceStop makes the place at key be stop instead, with every move that led to it; it changes nothing when the path already has stop. */
export function replaceStop(path: FlowPath, key: string, stop: FlowStop): FlowPath {
  if (stopKey(stop) === key || placeAt(path, stopKey(stop))) return path;
  const to = bare(stop);
  return {
    ...path,
    places: path.places.map((p) => ({
      ...p,
      ...(stopKey(p) === key ? to : {}),
      moves: p.moves.map((m) => (stopKey(m.to) === key ? { ...m, to } : m)),
    })),
  };
}

/** newMoment is words for a new moment that the path does not have yet. */
export function newMoment(path: FlowPath): FlowStop {
  let n = 1;
  let stop = momentStop("Something happens");
  while (placeAt(path, stopKey(stop))) stop = momentStop(`Something happens ${++n}`);
  return stop;
}

/** One link the registry has from a screen that the flow does not follow yet. */
export interface LinkOffer {
  region: string;
  to: string;
}

/** linkOffers lists the links the place's screen has that its moves do not use. */
export function linkOffers(place: FlowPlace, screens: ReadonlyMap<string, Screen>): LinkOffer[] {
  const seen = new Set(place.moves.map((m) => `${m.region}>${m.to.screen}`));
  const out: LinkOffer[] = [];
  for (const { region, to } of screens.get(place.screen)?.edges ?? []) {
    const key = `${region}>${to}`;
    if (region === "" || seen.has(key)) continue;
    seen.add(key);
    out.push({ region, to });
  }
  return out;
}

/** titleOf is what a card calls a stop: its screen's title, or the moment's words. */
export function titleOf(stop: FlowStop, screens: ReadonlyMap<string, Screen>): string {
  return stop.moment || screens.get(stop.screen)?.title || stop.screen;
}

/** isUnknown is whether a stop names a screen, or a state of one, that is not registered. */
export function isUnknown(stop: FlowStop, screens: ReadonlyMap<string, Screen>): boolean {
  if (stop.moment) return false;
  const screen = screens.get(stop.screen);
  return !screen || (stop.state !== "" && !screen.states.includes(stop.state));
}

/** A region as a list offers it: its name, and what it is called there. */
export interface RegionChoice {
  value: string;
  label: string;
}

/** regionChoices is the regions of a stop's screen, called by the label each shows when it has one, with its name where two share a label. */
export function regionChoices(stop: Pick<FlowStop, "screen">, screens: ReadonlyMap<string, Screen>): RegionChoice[] {
  const screen = screens.get(stop.screen);
  const labels = [...(screen ? regionLabels(screen) : [])];
  const isShared = (label: string) => labels.filter(([, other]) => other === label).length > 1;
  return labels.map(([value, label]) => ({ value, label: label === "" ? value : isShared(label) ? `${label} (${value})` : label }));
}

/** regionTitle is what a card calls the region a move uses. */
export function regionTitle(stop: Pick<FlowStop, "screen">, region: string, screens: ReadonlyMap<string, Screen>): string {
  const screen = screens.get(stop.screen);
  return (screen && regionLabels(screen).get(region)) || region;
}
