// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The app map's graph, from core.model: navigation structure only. Every
// to: in a screen's default layout or a form factor's override is a link; the
// links between two drawn screens are one edge, with an arrowhead at each end
// a link leads to (a tabs region's links are two-way). There is no order and
// no action wording: an edge is labelled with the region that navigates, or
// with how many links it stands for. Everything is sorted by ID, so the same
// model always gives the same graph (layout.ts relies on it).

import type { Flow, Model, NavItem, Region, Screen } from "@c65llc/starboard-core";

import { findRefs, refSyntax } from "../flows/refs.ts";

/** What the map shows: one platform or all ("") and whether proposed screens and links are drawn. */
export interface MapFilters {
  platform: string;
  showProposed: boolean;
  /** Keep only the screens within steps links of id; ignored when the other filters hide id. */
  focus?: { id: string; steps: 1 | 2 };
}

export const ALL_LINKS: MapFilters = { platform: "", showProposed: true };

export interface MapNode {
  id: string;
  title: string;
  area: string;
  /** The area's place in model.areas; an area the config lacks comes after them all. */
  areaIndex: number;
  presentation: string;
  proposed: boolean;
}

/** One to: as written, for the text alternative and the selected screen's panel. */
export interface MapLink {
  from: string;
  to: string;
  region: string;
  path: string;
  /** "tabs" for a tabs region's link, else the target's presentation, or "link" when it has none. */
  kind: string;
  twoWay: boolean;
  proposed: boolean;
  /** The target is a registered screen. */
  registered: boolean;
}

/** One drawn edge: every link between from and to, whose arrows point both ways when twoWay. */
export interface MapEdge {
  id: string;
  from: string;
  to: string;
  /** The region that navigates, or how many links there are when several do. */
  label: string;
  twoWay: boolean;
  proposed: boolean;
}

export interface MapGraph {
  nodes: MapNode[];
  edges: MapEdge[];
  /** Every to: from a drawn screen, to a drawn or unregistered one, self links included; by from, to, path. */
  links: MapLink[];
}

const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** mapPlatforms is the platforms the screens are on, in config order (each screen lists its own in that order). */
export function mapPlatforms(model: Model): string[] {
  const out: string[] = [];
  for (const s of model.screens) {
    let at = 0;
    for (const p of s.platforms) {
      const i = out.indexOf(p);
      if (i < 0) out.splice(at++, 0, p);
      else at = i + 1;
    }
  }
  return out;
}

/** screenProposed: proposed on the platform, or with "" on every platform it is on. */
export function screenProposed(s: Screen, platform: string): boolean {
  if (platform) return s.status[platform] === "proposed";
  return s.platforms.length > 0 && s.platforms.every((p) => s.status[p] === "proposed");
}

interface Via {
  kind: string;
  proposed: boolean;
}

/** vias maps each region and nav item path of s's default layout and every override to its kind and whether it, or a region around it, is proposed. */
function vias(s: Screen): Map<string, Via> {
  const out = new Map<string, Via>();
  const walk = (regions: Region[], inherited: boolean) => {
    for (const r of regions) visit(r, inherited);
  };
  const visit = (r: Region, inherited: boolean) => {
    const proposed = r.status ? r.status === "proposed" : inherited;
    out.set(r.path, { kind: r.kind, proposed });
    r.items.forEach((it: NavItem) => {
      out.set(it.path, { kind: r.kind, proposed: it.status ? it.status === "proposed" : proposed });
    });
    walk(r.children, proposed);
    if (r.item) visit(r.item, proposed);
  };
  walk(s.layout, false);
  for (const regions of Object.values(s.layouts)) walk(regions, false);
  return out;
}

/**
 * drawnOn is the layouts of s drawn on platform: for each of its form
 * factors, that form factor's override or else the default layout, as
 * "layout" or "layouts.<formFactor>". Null means every layout: no platform
 * is chosen, or the model doesn't say which form factors the platform has.
 */
function drawnOn(s: Screen, platform: string): Set<string> | null {
  const ffs = platform ? s.platformFormFactors?.[platform] : undefined;
  if (!ffs) return null;
  if (ffs.length === 0) return new Set(["layout"]);
  return new Set(ffs.map((ff) => (Object.hasOwn(s.layouts, ff) ? `layouts.${ff}` : "layout")));
}

/** layoutOf is the layout an edge's path is in: "layout" or "layouts.<formFactor>". */
const layoutOf = (path: string) => (path.startsWith("layouts.") ? path.slice(0, path.indexOf("[")) : "layout");

/**
 * neighbourhood is the IDs within steps links of id in graph, id included,
 * ignoring link direction: a screen you can only reach backwards is still
 * part of where you are. An id the graph lacks has no neighbourhood.
 */
export function neighbourhood(graph: MapGraph, id: string, steps: 1 | 2): Set<string> {
  const seen = new Set<string>();
  if (!graph.nodes.some((n) => n.id === id)) return seen;
  const next = new Map<string, string[]>();
  const join = (a: string, b: string) => (next.get(a)?.push(b) ?? next.set(a, [b]));
  for (const e of graph.edges) {
    join(e.from, e.to);
    join(e.to, e.from);
  }
  seen.add(id);
  let ring = [id];
  for (let i = 0; i < steps; i++) {
    const out: string[] = [];
    for (const u of ring)
      for (const v of next.get(u) ?? [])
        if (!seen.has(v)) {
          seen.add(v);
          out.push(v);
        }
    ring = out;
  }
  return seen;
}

/** buildMap is the map of model under filters. */
export function buildMap(model: Model, filters: MapFilters): MapGraph {
  const full = buildFiltered(model, filters);
  const { focus } = filters;
  if (!focus) return full;
  const keep = neighbourhood(full, focus.id, focus.steps);
  if (keep.size === 0) return full; // the filters hide it
  return {
    nodes: full.nodes.filter((n) => keep.has(n.id)),
    edges: full.edges.filter((e) => keep.has(e.from) && keep.has(e.to)),
    // A dead link stays with its kept screen: links promise every to: from a drawn screen.
    links: full.links.filter((l) => keep.has(l.from) && (keep.has(l.to) || !l.registered)),
  };
}

/** edgeOf is the one edge drawn for the links between a pair of screens. */
function edgeOf(first: MapLink, links: MapLink[]): MapEdge {
  const { from, to } = first;
  const twoWay = links.some((l) => l.twoWay || l.from !== from);
  const [a, b] = twoWay && to < from ? [to, from] : [from, to];
  const [region, ...others] = new Set(links.map((l) => l.region));
  return {
    id: `${a}${twoWay ? "<->" : "->"}${b}`,
    from: a,
    to: b,
    // The regions are named in the panel and the table; a longer label would spread the map.
    label: region !== undefined && others.length === 0 ? region : `${links.length} links`,
    twoWay,
    proposed: links.every((l) => l.proposed),
  };
}

function buildFiltered(model: Model, filters: MapFilters): MapGraph {
  const areaIndex = (area: string) => {
    const i = model.areas.indexOf(area);
    return i < 0 ? model.areas.length : i;
  };
  const all = new Map(model.screens.map((s) => [s.id, s]));
  const shown = new Map<string, MapNode>();
  for (const s of model.screens) {
    if (filters.platform && !s.platforms.includes(filters.platform)) continue;
    const proposed = screenProposed(s, filters.platform);
    if (proposed && !filters.showProposed) continue;
    shown.set(s.id, {
      id: s.id,
      title: s.title,
      area: s.area,
      areaIndex: areaIndex(s.area),
      presentation: s.presentation,
      proposed,
    });
  }

  const links: MapLink[] = [];
  for (const s of model.screens) {
    const from = shown.get(s.id);
    if (!from) continue;
    const at = vias(s);
    const layouts = drawnOn(s, filters.platform);
    for (const e of s.edges) {
      if (layouts && !layouts.has(layoutOf(e.path))) continue; // not drawn on the platform
      const target = all.get(e.to);
      const to = shown.get(e.to);
      if (target && !to) continue; // registered, but filtered out
      const via = at.get(e.path) ?? { kind: "", proposed: false };
      const twoWay = via.kind === "tabs";
      const proposed = via.proposed || from.proposed || (to?.proposed ?? false);
      if (proposed && !filters.showProposed) continue;
      links.push({
        from: s.id,
        to: e.to,
        region: e.region,
        path: e.path,
        kind: twoWay ? "tabs" : target?.presentation || "link",
        twoWay,
        proposed,
        registered: target !== undefined,
      });
    }
  }
  // A form factor's override usually restates the default layout, so an
  // override's link counts only when other links, as shipped as it is,
  // already go every way it does (a tabs link goes both ways), as the
  // generated app map does. Shipped overrides are counted first, so a
  // proposed one never stands in for them.
  const joined = { any: new Set<string>(), shipped: new Set<string>() };
  const join = (l: MapLink) => {
    const ways = l.twoWay ? [`${l.from}->${l.to}`, `${l.to}->${l.from}`] : [`${l.from}->${l.to}`];
    for (const w of ways) {
      joined.any.add(w);
      if (!l.proposed) joined.shipped.add(w);
    }
  };
  const isOverride = (l: MapLink) => l.path.startsWith("layouts.");
  links.filter((l) => !isOverride(l)).forEach(join);
  const overrides = links.filter(isOverride).sort((x, y) => Number(x.proposed) - Number(y.proposed));
  const kept = new Set(
    overrides.filter((l) => {
      const by = l.proposed ? joined.any : joined.shipped;
      if (by.has(`${l.from}->${l.to}`) && (!l.twoWay || by.has(`${l.to}->${l.from}`))) return false;
      join(l);
      return true;
    }),
  );
  const counted = links.filter((l) => !isOverride(l) || kept.has(l));
  links.splice(0, links.length, ...counted);
  links.sort((a, b) => cmp(a.from, b.from) || cmp(a.to, b.to) || cmp(a.path, b.path));

  // A drawn edge joins two different drawn screens, and stands for every
  // link between them: one line per pair, however many regions lead across,
  // or a dozen screens become a tangle. It has an arrowhead at each end a
  // link leads to, and is proposed only when all its links are.
  const pairs = new Map<string, { first: MapLink; links: MapLink[] }>();
  for (const l of links) {
    if (!l.registered || l.from === l.to) continue;
    const pair = JSON.stringify([l.from, l.to].sort(cmp));
    const had = pairs.get(pair);
    if (had) had.links.push(l);
    else pairs.set(pair, { first: l, links: [l] });
  }
  const drawn = [...pairs.values()].map((p) => edgeOf(p.first, p.links)).sort(byId);

  return { nodes: [...shown.values()].sort((a, b) => a.areaIndex - b.areaIndex || byId(a, b)), edges: drawn, links };
}

/** The fewest lines that can tangle: under this a map is readable however they run. */
const CROWDED_LINES = 24;
/** The lines for each screen past which they cross more than they lead. */
const CROWDED_LINES_PER_SCREEN = 2;

/** isCrowded is whether a graph has too many lines to follow when it is all drawn at once. */
export function isCrowded(graph: MapGraph): boolean {
  return graph.edges.length > Math.max(CROWDED_LINES, CROWDED_LINES_PER_SCREEN * graph.nodes.length);
}

/**
 * entryOf is the screen a map too large to show whole opens on: the one most
 * flows start from, a root screen where several tie, else the first that no other screen leads to, else the
 * first. Null only for a graph with no screens.
 */
export function entryOf(model: Model, graph: MapGraph): string | null {
  const syntax = refSyntax(model.refPattern);
  const starts = new Map<string, number>();
  for (const flow of model.flows) {
    const id = flow.steps.map((s) => s.screen || findRefs(s.text, syntax)[0]?.screen).find(Boolean);
    if (id) starts.set(id, (starts.get(id) ?? 0) + 1);
  }
  const isRoot = (n: MapNode) => Number(n.presentation === "root");
  const started = graph.nodes.filter((n) => starts.has(n.id)).sort((a, b) => (starts.get(b.id) ?? 0) - (starts.get(a.id) ?? 0) || isRoot(b) - isRoot(a))[0];
  const led = new Set(graph.links.filter((l) => l.from !== l.to).map((l) => l.to));
  return (started ?? graph.nodes.find((n) => !led.has(n.id)) ?? graph.nodes[0])?.id ?? null;
}

/** A flow passing through a screen, and the first step that references it. */
export interface FlowThrough {
  flow: Flow;
  step: number;
}

/** flowsThrough lists, in file order, the flows with a step that references screen id, each at the first such step. */
export function flowsThrough(model: Model, id: string): FlowThrough[] {
  const syntax = refSyntax(model.refPattern);
  const out: FlowThrough[] = [];
  for (const flow of model.flows) {
    const step = flow.steps.find((s) => s.screen === id || findRefs(s.text, syntax).some((r) => r.screen === id));
    if (step) out.push({ flow, step: step.number });
  }
  return out;
}
