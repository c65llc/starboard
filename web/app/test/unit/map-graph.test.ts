// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Model, Region, Screen } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { buildMap, entryOf, isCrowded, neighbourhood, type MapFilters } from "../../src/map/graph.ts";
import { REF_PATTERN } from "./ref-pattern.ts";

function screen(id: string, to: string[] = [], proposed = false): Screen {
  const state = proposed ? "proposed" : "shipped";
  return {
    id,
    title: id,
    area: "x",
    purpose: "",
    presentation: "push",
    status: { web: state },
    platforms: ["web"],
    formFactors: ["phone"],
    states: [],
    layout: [],
    layouts: {},
    edges: to.map((t, i) => ({ from: id, to: t, region: "r", path: `layout[${i}]`, line: 1 })),
    files: {},
    line: 1,
  };
}

/** a→b→c→d, e→b, c→a (cycle), f isolated, g proposed with b→g. */
function app(): Model {
  return {
    screens: [screen("a", ["b"]), screen("b", ["c", "g", "nowhere"]), screen("c", ["d", "a"]), screen("d", ["gone"]), screen("e", ["b"]), screen("f"), screen("g", [], true)],
    flows: [],
    areas: ["x"],
    idPattern: "",
    refPattern: REF_PATTERN,
    flowIdPattern: "",
    flowKeys: [],
    kinds: [],
    presentations: [],
    widgets: [],
    styleRoles: [],
    kindInfo: [],
  };
}

const ids = (m: Model, f: Partial<MapFilters>) =>
  buildMap(m, { platform: "", showProposed: true, ...f }).nodes.map((n) => n.id).sort();

describe("buildMap focus", () => {
  it("keeps the screens one link away, in either direction", () => {
    expect(ids(app(), { focus: { id: "b", steps: 1 } })).toEqual(["a", "b", "c", "e", "g"]);
    expect(ids(app(), { focus: { id: "b", steps: 1 }, showProposed: false })).toEqual(["a", "b", "c", "e"]);
  });

  it("two steps reaches further", () => {
    expect(ids(app(), { focus: { id: "b", steps: 2 } })).toEqual(["a", "b", "c", "d", "e", "g"]);
  });

  it("an isolated screen is alone", () => {
    expect(ids(app(), { focus: { id: "f", steps: 2 } })).toEqual(["f"]);
  });

  it("ignores a focus the filters hide", () => {
    const all = ids(app(), { showProposed: false });
    expect(all).not.toContain("g");
    expect(ids(app(), { showProposed: false, focus: { id: "g", steps: 1 } })).toEqual(all);
  });

  it("keeps exactly the edges and links between kept screens", () => {
    const g = buildMap(app(), { platform: "", showProposed: true, focus: { id: "b", steps: 1 } });
    expect(g.edges.map((e) => `${e.from}>${e.to}`).sort()).toEqual(["a>b", "b>c", "b>g", "c>a", "e>b"]);
    expect(g.links.every((l) => g.nodes.some((n) => n.id === l.from))).toBe(true);
    const links = g.links.map((l) => `${l.from}>${l.to}`);
    expect(links).not.toContain("c>d");
    expect(links).toContain("b>nowhere");
    expect(links).not.toContain("d>gone");
  });
});

describe("buildMap layout overrides", () => {
  const region = (kind: string, path: string, status = ""): Region =>
    ({ name: kind, kind, label: "", to: "", requires: "", status, platformNote: "", width: "", path, items: [], children: [] }) as unknown as Region;

  // A link that only a form factor's override has keeps its region's kind and status.
  function overridden(): Model {
    const a = screen("a");
    a.layouts = { wide: [region("tabs", "layouts.wide[0]"), region("action", "layouts.wide[1]", "proposed")] };
    a.edges = [
      { from: "a", to: "b", region: "tabs", path: "layouts.wide[0]", line: 1 },
      { from: "a", to: "c", region: "action", path: "layouts.wide[1]", line: 2 },
    ];
    return { ...app(), screens: [a, screen("b"), screen("c")] };
  }

  it("draws an override's tabs link as two-way", () => {
    const g = buildMap(overridden(), { platform: "", showProposed: true });
    const tab = g.links.find((l) => l.to === "b");
    expect(tab?.kind).toBe("tabs");
    expect(tab?.twoWay).toBe(true);
  });

  it("draws an override link that repeats a default link only once", () => {
    const a = screen("a");
    a.layout = [region("action", "layout[0]"), region("tabs", "layout[1]")];
    a.layouts = { wide: [region("tabs", "layouts.wide[0]"), region("action", "layouts.wide[1]"), region("nav", "layouts.wide[2]")] };
    a.edges = [
      { from: "a", to: "c", region: "action", path: "layout[0]", line: 1 },
      { from: "a", to: "b", region: "tabs", path: "layout[1]", line: 2 },
      { from: "a", to: "b", region: "tabs", path: "layouts.wide[0]", line: 3 },
      { from: "a", to: "c", region: "action", path: "layouts.wide[1]", line: 4 },
      { from: "a", to: "b", region: "nav", path: "layouts.wide[2]", line: 5 },
    ];
    const g = buildMap({ ...app(), screens: [a, screen("b"), screen("c")] }, { platform: "", showProposed: true });
    expect(g.edges.map((e) => e.id)).toEqual(["a->c", "a<->b"]);
    expect(g.links.map((l) => l.path)).toEqual(["layout[1]", "layout[0]"]);
  });

  it("keeps an override's tabs link when the default goes only one way", () => {
    const a = screen("a");
    a.layout = [region("action", "layout[0]")];
    a.layouts = { wide: [region("tabs", "layouts.wide[0]")] };
    a.edges = [
      { from: "a", to: "b", region: "action", path: "layout[0]", line: 1 },
      { from: "a", to: "b", region: "tabs", path: "layouts.wide[0]", line: 2 },
    ];
    const g = buildMap({ ...app(), screens: [a, screen("b")] }, { platform: "", showProposed: true });
    expect(g.edges.some((e) => e.twoWay && e.from === "a" && e.to === "b")).toBe(true);
  });

  it("a shipped override link keeps its pair shipped over a proposed one", () => {
    const a = screen("a");
    a.layout = [region("tabs", "layout[0]", "proposed")];
    a.layouts = { wide: [region("tabs", "layouts.wide[0]", "proposed"), region("tabs", "layouts.wide[1]")] };
    a.edges = [
      { from: "a", to: "b", region: "tabs", path: "layout[0]", line: 1 },
      { from: "a", to: "b", region: "tabs", path: "layouts.wide[0]", line: 2 },
      { from: "a", to: "b", region: "tabs", path: "layouts.wide[1]", line: 3 },
    ];
    const m = { ...app(), screens: [a, screen("b")] };
    for (const showProposed of [true, false]) {
      const g = buildMap(m, { platform: "", showProposed });
      expect(g.edges.map((e) => [e.id, e.proposed])).toEqual([["a<->b", false]]);
    }
    expect(buildMap(m, { platform: "", showProposed: true }).links.map((l) => l.path)).toEqual(["layout[0]", "layouts.wide[1]"]);
  });

  it("a platform shows only the links of the layouts drawn on it", () => {
    const a = screen("a");
    a.platforms = ["ios", "android"];
    a.status = { ios: "shipped", android: "shipped" };
    a.platformFormFactors = { ios: ["iphone"], android: ["android-phone"] };
    a.layout = [region("action", "layout[0]")];
    a.layouts = { iphone: [region("action", "layouts.iphone[0]")] };
    a.edges = [
      { from: "a", to: "b", region: "action", path: "layout[0]", line: 1 },
      { from: "a", to: "c", region: "action", path: "layouts.iphone[0]", line: 2 },
    ];
    const b = { ...screen("b"), platforms: ["ios", "android"], status: { ios: "shipped", android: "shipped" } };
    const c = { ...screen("c"), platforms: ["ios", "android"], status: { ios: "shipped", android: "shipped" } };
    const m = { ...app(), screens: [a, b, c] };
    const to = (platform: string) => buildMap(m, { platform, showProposed: true }).links.map((l) => l.to);
    expect(to("android")).toEqual(["b"]);
    expect(to("ios")).toEqual(["c"]);
    expect(to("")).toEqual(["b", "c"]);
  });

  it("a form factor named like an object property falls back to the default layout", () => {
    const a = { ...screen("a", ["b"]), platformFormFactors: { web: ["constructor"] } };
    const g = buildMap({ ...app(), screens: [a, screen("b")] }, { platform: "web", showProposed: true });
    expect(g.links.map((l) => l.to)).toEqual(["b"]);
  });

  it("hides an override's proposed link when proposed content is hidden", () => {
    const g = buildMap(overridden(), { platform: "", showProposed: false });
    expect(g.links.map((l) => l.to)).not.toContain("c");
    expect(g.links.map((l) => l.to)).toContain("b");
  });
});

describe("neighbourhood", () => {
  it("returns the ids within steps, itself included, and nothing for an unknown id", () => {
    const g = buildMap(app(), { platform: "", showProposed: true });
    expect([...neighbourhood(g, "d", 1)].sort()).toEqual(["c", "d"]);
    expect([...neighbourhood(g, "d", 2)].sort()).toEqual(["a", "b", "c", "d"]);
    expect(neighbourhood(g, "zzz", 2).size).toBe(0);
  });
});

describe("the edge between a pair of screens", () => {
  const pair = (a: string[], b: string[]) => buildMap({ ...app(), screens: [screen("a", a), screen("b", b)] }, { platform: "", showProposed: true });
  const lines = (g: ReturnType<typeof buildMap>) => g.edges.map((e) => [e.id, e.label, e.twoWay]);

  it("is one line for several links, counted, while the links stay listed apart", () => {
    const m = { ...app(), screens: [screen("a", ["b", "b", "b"]), screen("b")] };
    m.screens[0]?.edges.forEach((e, i) => (e.region = `r${i}`));
    const g = buildMap(m, { platform: "", showProposed: true });
    expect(lines(g)).toEqual([["a->b", "3 links", false]]);
    expect(g.links).toHaveLength(3);
  });

  it("points both ways when links lead both ways, and keeps the region's name when there is one", () => {
    expect(lines(pair(["b"], ["a"]))).toEqual([["a<->b", "r", true]]);
    expect(lines(pair([], ["a"]))).toEqual([["b->a", "r", false]]);
  });

  it("is proposed only when all its links are", () => {
    const m = { ...app(), screens: [screen("a", ["b"], true), screen("b")] };
    expect(buildMap(m, { platform: "", showProposed: true }).edges[0]?.proposed).toBe(true);
    expect(pair(["b"], ["a"]).edges[0]?.proposed).toBe(false);
  });
});

describe("isCrowded", () => {
  const ids = Array.from({ length: 30 }, (_, i) => `s${i}`);
  /** n screens that each link to the next few. */
  const ring = (n: number, links: number) => {
    const m = { ...app(), screens: ids.slice(0, n).map((id, i) => screen(id, Array.from({ length: links }, (_, k) => ids[(i + k + 1) % n] ?? id))) };
    return isCrowded(buildMap(m, { platform: "", showProposed: true }));
  };

  it("is a map with many more lines than screens, not a long or a small one", () => {
    expect(ring(12, 3)).toBe(true);
    expect(ring(30, 1)).toBe(false);
    expect(ring(6, 2)).toBe(false);
  });
});

describe("entryOf", () => {
  const all = { platform: "", showProposed: true };
  const flow = (id: string, first: string) => ({ id, title: id, steps: [{ number: 1, text: "", screen: first, region: "", state: "", branches: [], code: "", line: 1 }] }) as unknown as Model["flows"][number];

  it("is where most flows start, then the first screen nothing leads to, then the first", () => {
    const m = app();
    expect(entryOf({ ...m, flows: [flow("one", "d"), flow("two", "c"), flow("three", "c")] }, buildMap(m, all))).toBe("c");
    const rooted = { ...m, flows: [flow("one", "c"), flow("two", "d")], screens: m.screens.map((s) => (s.id === "d" ? { ...s, presentation: "root" } : s)) };
    expect(entryOf(rooted, buildMap(rooted, all))).toBe("d");
    expect(entryOf(m, buildMap(m, all))).toBe("e");
    const loop = { ...m, screens: [screen("a", ["b"]), screen("b", ["a"])] };
    expect(entryOf(loop, buildMap(loop, all))).toBe("a");
    expect(entryOf({ ...m, screens: [] }, buildMap({ ...m, screens: [] }, all))).toBeNull();
  });
});
