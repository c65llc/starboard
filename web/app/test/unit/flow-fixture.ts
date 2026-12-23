// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Small screens and paths for the flow editor's tests, written as the path's
// own text reads: path(["@a", "#go -> @b", '-> "Words" when "x"'], ["@b"]).

import type { FlowMove, FlowPath, FlowStop, Region, Screen } from "@c65llc/starboard-core";

export function region(name: string, label = "", children: Region[] = []): Region {
  return { name, kind: "button", label, to: "", requires: "", status: "", platformNote: "", width: "", style: {}, widget: "", inWidget: "", set: {}, children, item: null, empty: null, items: [], path: name, line: 1 };
}

/** screen is a registered screen whose regions lead where links says. */
export function screen(id: string, title: string, links: Record<string, string> = {}, more: Partial<Screen> = {}): Screen {
  const edges = Object.entries(links).map(([from, to]) => ({ from: id, to, region: from, path: from, line: 1 }));
  return { id, title, area: "", purpose: "", presentation: "push", status: {}, platforms: [], formFactors: [], states: [], layout: Object.keys(links).map((name) => region(name)), layouts: {}, edges, files: {}, line: 1, ...more };
}

export const byId = (...screens: Screen[]): Map<string, Screen> => new Map(screens.map((s) => [s.id, s]));

export function stop(text: string): FlowStop {
  if (text.startsWith('"')) return { screen: "", state: "", moment: text.slice(1, -1) };
  const [id = "", state = ""] = text.slice(1).split("~");
  return { screen: id, state, moment: "" };
}

function move(text: string): FlowMove {
  const [, from = "", to = "", when = ""] = /^(?:#(\S+) )?-> (@\S+|"[^"]*")(?: when "([^"]*)")?$/.exec(text) ?? [];
  return { region: from, to: stop(to), when, comments: [], note: "", line: 0 };
}

export function path(...places: [string, ...string[]][]): FlowPath {
  return { places: places.map(([at, ...moves]) => ({ ...stop(at), moves: moves.map(move), comments: [], note: "", line: 0 })), comments: [] };
}

/** written is p as the arguments of path that make it, so a test reads as the file does. */
export function written(p: FlowPath): string[][] {
  const name = (s: FlowStop) => (s.moment ? `"${s.moment}"` : `@${s.screen}${s.state ? `~${s.state}` : ""}`);
  return p.places.map((at) => [name(at), ...at.moves.map((m) => `${m.region ? `#${m.region} ` : ""}-> ${name(m.to)}${m.when ? ` when "${m.when}"` : ""}`)]);
}

/** present is value, or a failure that says what was missing. */
export function present<T>(value: T | undefined, what = "value"): T {
  if (value === undefined) throw new Error(`No ${what}`);
  return value;
}
