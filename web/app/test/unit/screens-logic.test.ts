// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Diagnostic, Flow, Region, Screen, Widget } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import {
  findRegion,
  fixable,
  flowsUsing,
  layoutValue,
  layoutSourceValue,
  listRows,
  screenMatches,
  screensWithErrors,
  moveTarget,
  newScreenProblem,
  navigatesTo,
  regionName,
  insertAt,
  placeTarget,
  fieldOf,
  hiddenRows,
  siblingPath,
  targetOf,
  treeRows,
  uniqueName,
  visibleRange,
  yamlSource,
} from "../../src/screens/logic.ts";

function region(name: string, path: string, more: Partial<Region> = {}): Region {
  return {
    name,
    kind: "text",
    label: "",
    to: "",
    requires: "",
    status: "",
    platformNote: "",
    width: "",
    style: {},
    widget: "",
    inWidget: "",
    set: {},
    children: [],
    item: null,
    empty: null,
    items: [],
    path,
    line: 1,
    ...more,
  };
}

function screen(id: string, more: Partial<Screen> = {}): Screen {
  return {
    id,
    title: id,
    area: id.split(".")[0] ?? "",
    purpose: "",
    presentation: "push",
    status: { ios: "shipped" },
    platforms: ["ios"],
    formFactors: ["phone"],
    states: [],
    layout: [],
    layouts: {},
    edges: [],
    files: {},
    line: 1,
    ...more,
  };
}

const timelineLayout: Region[] = [
  region("app-bar", "layout[0]", {
    kind: "bar",
    children: [region("title", "layout[0].children[0]"), region("members", "layout[0].children[1]")],
  }),
  region("days", "layout[1]", {
    kind: "list",
    item: region("", "layout[1].item", { kind: "card", label: "Activity", to: "activity.detail" }),
    empty: { label: "No activities yet" },
  }),
  region("add-activity", "layout[2]", { kind: "primary-action", label: "Add", to: "activity.add" }),
  region("tabs", "layout[3]", {
    kind: "tabs",
    items: [{ label: "Timeline", to: "trip.timeline", requires: "", status: "", path: "layout[3].items[0]", line: 1 }],
  }),
];

/** at is xs[i], which the test expects to exist. */
function at<T>(xs: T[], i: number): T {
  const x = xs[i];
  if (x === undefined) throw new Error(`no element ${i}`);
  return x;
}

describe("the screen list", () => {
  const screens = [
    screen("trip.timeline", { title: "Timeline" }),
    screen("activity.add", { status: { ios: "shipped", android: "proposed" } }),
    screen("trip.map"),
  ];

  it("matches words in the ID or title, ignoring case, and status:<value> on any platform", () => {
    expect(screenMatches(at(screens, 0), "TIMEline")).toBe(true);
    expect(screenMatches(at(screens, 0), "trip. line")).toBe(true);
    expect(screenMatches(at(screens, 0), "trip. map")).toBe(false);
    expect(screenMatches(at(screens, 1), "status:proposed")).toBe(true);
    expect(screenMatches(at(screens, 0), "status:proposed")).toBe(false);
    expect(screenMatches(at(screens, 0), "  ")).toBe(true);
  });

  it("ignores a status: still waiting for its value, rather than hiding every screen", () => {
    expect(screenMatches(at(screens, 0), "status:")).toBe(true);
    expect(screenMatches(at(screens, 0), "trip status:")).toBe(true);
    expect(listRows(screens, "status:")).toHaveLength(5);
  });

  it("groups by area in first-seen order", () => {
    const rows = listRows(screens, "");
    expect(rows.map((r) => (r.kind === "area" ? `#${r.area}` : r.screen.id))).toEqual([
      "#trip",
      "trip.timeline",
      "trip.map",
      "#activity",
      "activity.add",
    ]);
    expect(listRows(screens, "nothing")).toEqual([]);
  });

  it("windows the rows in view, with overscan, clamped to the list", () => {
    expect(visibleRange(0, 300, 30, 1000, 5)).toEqual({ first: 0, last: 15 });
    expect(visibleRange(3000, 300, 30, 1000, 5)).toEqual({ first: 95, last: 115 });
    expect(visibleRange(29_900, 300, 30, 1000, 5)).toEqual({ first: 991, last: 1000 });
    expect(visibleRange(0, 300, 30, 0)).toEqual({ first: 0, last: 0 });
  });
});

describe("the region tree", () => {
  it("flattens depth first, children then a list's item", () => {
    const rows = treeRows(timelineLayout);
    expect(rows.map((r) => `${r.depth}:${regionName(r.region)}`)).toEqual([
      "0:app-bar",
      "1:title",
      "1:members",
      "0:days",
      "1:item",
      "0:add-activity",
      "0:tabs",
    ]);
    expect(rows[2]).toMatchObject({ parent: 0, index: 1, count: 2, movable: true });
    expect(rows[4]).toMatchObject({ parent: 3, movable: false });
  });

  it("moves within its list, never past either end, and never a list's item", () => {
    const rows = treeRows(timelineLayout);
    expect(moveTarget(at(rows, 5), -1)).toEqual({ index: 1, path: "layout[1]" });
    expect(moveTarget(at(rows, 5), 1)).toEqual({ index: 3, path: "layout[3]" });
    expect(moveTarget(at(rows, 0), -1)).toBeNull();
    expect(moveTarget(at(rows, 6), 1)).toBeNull();
    expect(moveTarget(at(rows, 2), -1)).toEqual({ index: 0, path: "layout[0].children[0]" });
    expect(moveTarget(at(rows, 4), -1)).toBeNull();
    expect(siblingPath("layouts.web-wide[0].children[3]", 1)).toBe("layouts.web-wide[0].children[1]");
  });

  it("+ Region goes after the selection, after a list when its item is selected, else at the end", () => {
    const rows = treeRows(timelineLayout);
    // Nothing selected: the end of the layout.
    expect(insertAt(rows, undefined, "", timelineLayout.length)).toEqual({ into: "", index: 4, path: "layout[4]" });
    // A top-level region: after it.
    expect(insertAt(rows, at(rows, 5), "", 4)).toEqual({ into: "", index: 3, path: "layout[3]" });
    // A child: after it, among its siblings.
    expect(insertAt(rows, at(rows, 1), "", 4)).toEqual({ into: "layout[0]", index: 1, path: "layout[0].children[1]" });
    // A list's item: after the list, not at the end of the layout.
    expect(insertAt(rows, at(rows, 4), "", 4)).toEqual({ into: "", index: 2, path: "layout[2]" });
    // In an override, the root is layouts.<form factor>.
    const wide = treeRows([region("side", "layouts.w[0]"), region("main", "layouts.w[1]")]);
    expect(insertAt(wide, at(wide, 0), "layouts.w", 2)).toEqual({ into: "layouts.w", index: 1, path: "layouts.w[1]" });
  });

  it("hides in a state the regions of other states, with all inside them", () => {
    const rows = treeRows([
      region("timer", "layout[0]", { in: ["hold", "rest"], children: [region("ring", "layout[0].children[0]")] }),
      region("title", "layout[1]"),
    ]);
    expect([...hiddenRows(rows, "focus")]).toEqual([
      ["layout[0]", { name: "timer", states: ["hold", "rest"] }],
      ["layout[0].children[0]", { name: "ring", states: ["hold", "rest"] }],
    ]);
    expect(hiddenRows(rows, "hold").size).toBe(0);
    expect(hiddenRows(rows, "").size).toBe(0);
  });

  it("names the field a finding is about by its rule, else by the end of its path", () => {
    expect(fieldOf({ rule: "duplicate-region", path: "screens.a.b.layout[1]" })).toBe("Name");
    expect(fieldOf({ rule: "x", path: "screens.a.b.purpose" })).toBe("Purpose");
    expect(fieldOf({ rule: "x", path: "screens.a.b" })).toBeUndefined();
    expect(fieldOf({ rule: "x", path: "screens.a.constructor" })).toBeUndefined();
  });

  it("finds a region by path, and names new regions uniquely", () => {
    expect(findRegion(timelineLayout, "layout[1].item")?.label).toBe("Activity");
    expect(findRegion(timelineLayout, "layout[9]")).toBeNull();
    expect(uniqueName([timelineLayout], "region")).toBe("region");
    expect(uniqueName([timelineLayout, [region("title-2", "x")]], "title")).toBe("title-3");
  });

  it("writes a layout back as the mappings screens.yaml holds", () => {
    const wide = [region("side", "layouts.w[0]", { kind: "nav", width: "240" }), region("main", "layouts.w[1]", { width: "1/3" })];
    expect(layoutValue(timelineLayout)).toEqual([
      {
        region: "app-bar",
        kind: "bar",
        children: [
          { region: "title", kind: "text" },
          { region: "members", kind: "text" },
        ],
      },
      { region: "days", kind: "list", item: { kind: "card", label: "Activity", to: "activity.detail" }, empty: { label: "No activities yet" } },
      { region: "add-activity", kind: "primary-action", label: "Add", to: "activity.add" },
      { region: "tabs", kind: "tabs", items: [{ label: "Timeline", to: "trip.timeline" }] },
    ]);
    expect(layoutValue(wide)).toEqual([
      { region: "side", kind: "nav", width: 240 },
      { region: "main", kind: "text", width: "1/3" },
    ]);
  });

  it("keeps link params when a layout is written back, as an override copies it", () => {
    const chips = [
      region("minis", "layout[0]", { kind: "action", label: "Minis", to: "catalog.browse", params: { category: "minis" } }),
      region("menu", "layout[1]", {
        kind: "menu",
        items: [{ label: "Print", to: "store.home", params: { collection: "print" }, requires: "", status: "", path: "layout[1].items[0]", line: 0 }],
      }),
    ];
    expect(layoutValue(chips)).toEqual([
      { region: "minis", kind: "action", label: "Minis", to: "catalog.browse", params: { category: "minis" } },
      { region: "menu", kind: "menu", items: [{ label: "Print", to: "store.home", params: { collection: "print" } }] },
    ]);
  });

  it("does not move a part of a widget instance, only the instance", () => {
    const pro = region("pro", "layout[0]", { widget: "price-card", children: [region("pro/name", "layout[0].children[0]", { inWidget: "price-card" })] });
    expect(treeRows([pro]).map((r) => [r.region.name, r.movable])).toEqual([
      ["pro", true],
      ["pro/name", false],
    ]);
  });

  it("inserts after a widget instance when one of its nested parts is selected", () => {
    const leaf = region("pro/choose", "layout[1].children[0].children[0]", { inWidget: "price-card" });
    const box = region("pro/box", "layout[1].children[0]", { kind: "section", inWidget: "price-card", children: [leaf] });
    const pro = region("pro", "layout[1]", { kind: "section", widget: "price-card", children: [box] });
    const layout = [region("title", "layout[0]"), pro];
    const rows = treeRows(layout);
    const selected = rows.find((r) => r.region === leaf);
    expect(insertAt(rows, selected, "", layout.length)).toEqual({ into: "", index: 2, path: "layout[2]" });
  });

  it("writes a widget instance as its declaration, not its expanded copy, and keeps a style", () => {
    const pro = region("pro", "layout[0]", {
      kind: "section",
      widget: "price-card",
      status: "planned",
      set: { choose: { label: "Go Pro" }, name: { to: "plans.home" } },
      children: [region("pro/choose", "layout[0].children[0]", { inWidget: "price-card", kind: "primary-action" })],
    });
    const styled = region("hero", "layout[1]", { style: { surface: "color.surface.raised" } });
    expect(layoutValue([pro, styled])).toEqual([
      { region: "pro", widget: "price-card", status: "planned", set: { choose: { label: "Go Pro" }, name: { to: "plans.home" } } },
      { region: "hero", kind: "text", style: { surface: "color.surface.raised" } },
    ]);
    expect(layoutValue([region("bare", "layout[0]", { widget: "price-card" })])).toEqual([{ region: "bare", widget: "price-card" }]);
  });
});

describe("references", () => {
  it("lists the flows on a screen and where it navigates", () => {
    // A flow uses a screen its entry or any reference names (core's
    // flow.screens), as the CLI's catalog counts it: d names trip.timeline
    // only in prose or its diagram, which no step's first reference shows.
    const flow = (id: string, entry: string, screens: string[], steps: Flow["steps"] = []): Flow => ({
      id,
      file: `f/${id}.md`,
      title: id.toUpperCase(),
      status: "shipped",
      entry,
      frontMatterId: id,
      actors: [],
      platforms: [],
      steps,
      screens,
      hasSections: true,
      description: "",
      path: { places: [], comments: [] },
    });
    const flows: Flow[] = [
      flow("a", "trip.timeline", ["trip.timeline"]),
      flow("b", "x.y", ["x.y", "trip.timeline"], [{ number: 1, text: "", screen: "trip.timeline", region: "", state: "", branches: [], code: "", line: 1 }]),
      flow("c", "x.y", ["x.y"]),
      flow("d", "x.y", ["x.y", "trip.timeline"]),
    ];
    expect(flowsUsing(flows, "trip.timeline").map((f) => f.id)).toEqual(["a", "b", "d"]);
    const edge = (to: string) => ({ from: "s.a", to, region: "r", path: "layout[0]", line: 1 });
    expect(navigatesTo(screen("s.a", { edges: [edge("x.b"), edge("x.c"), edge("x.b")] }))).toEqual(["x.b", "x.c"]);
  });
});

describe("lint findings", () => {
  const screens = [
    screen("trip", { layout: [] }),
    screen("trip.timeline", {
      layout: timelineLayout,
      layouts: { "web-wide": [region("shell", "layouts.web-wide[0]", { children: [region("side", "layouts.web-wide[0].children[0]")] })] },
    }),
  ];
  const flows: Flow[] = [
    { id: "add", file: "docs/flows/flows/add.md", title: "Add", status: "shipped", entry: "", frontMatterId: "add", actors: [], platforms: [], steps: [], screens: [], hasSections: true, description: "", path: { places: [], comments: [] } },
  ];
  const d = (path: string, file = "docs/flows/screens.yaml", fix = false): Diagnostic => ({
    rule: "r",
    severity: "warn",
    file,
    path,
    message: "m",
    ...(fix ? { fix: { description: "run starboard fmt" } } : {}),
  });

  it("selects widget metadata and its deepest region without a synthetic screen", () => {
    const widgets: Widget[] = [{ id: "toolbar", title: "Toolbar", purpose: "", tokens: "", base: "", line: 1, layout: [region("bar", "layout[0]", { kind: "bar", children: [region("title", "layout[0].children[0]")] })] }];
    expect(targetOf(d("widgets.toolbar.layout[0].children[0].label"), screens, flows, "docs/flows/screens.yaml", widgets)).toEqual({ kind: "widget", widget: "toolbar", region: "layout[0].children[0]", field: "Label" });
    expect(targetOf(d("widgets.toolbar.tokens"), screens, flows, "docs/flows/screens.yaml", widgets)).toEqual({ kind: "widget", widget: "toolbar", field: "Token widget" });
    expect(targetOf(d("widgets.gone.layout[0]"), screens, flows, "docs/flows/screens.yaml", widgets)).toEqual({ kind: "source" });
  });

  it("selects the deepest region a registry path names, under the longest matching ID", () => {
    expect(targetOf(d("screens.trip.timeline.layout[2].label"), screens, flows)).toEqual({
      kind: "screen",
      screen: "trip.timeline",
      region: "layout[2]",
      field: "Label",
    });
    expect(targetOf(d("screens.trip.timeline.layout[0].children[1]"), screens, flows)).toEqual({
      kind: "screen",
      screen: "trip.timeline",
      region: "layout[0].children[1]",
    });
    expect(targetOf(d("screens.trip.timeline.layout[3].items[0].to"), screens, flows)).toMatchObject({ region: "layout[3]" });
    expect(targetOf(d("screens.trip.timeline.layouts.web-wide[0].children[0].width"), screens, flows)).toEqual({
      kind: "screen",
      screen: "trip.timeline",
      region: "layouts.web-wide[0].children[0]",
      formFactor: "web-wide",
      field: "Width",
    });
    expect(targetOf(d("screens.trip.timeline.purpose"), screens, flows)).toEqual({ kind: "screen", screen: "trip.timeline", field: "Purpose" });
    expect(targetOf(d("screens.trip"), screens, flows)).toEqual({ kind: "screen", screen: "trip" });
  });

  it("opens a flow file's flow, and points nowhere otherwise", () => {
    expect(targetOf(d("", "docs/flows/flows/add.md"), screens, flows)).toEqual({ kind: "flow", flow: "add" });
    expect(targetOf(d("", "docs/flows/generated/screens.md"), screens, flows)).toEqual({ kind: "none" });
    expect(targetOf(d("screens.gone.layout[0]"), screens, flows)).toEqual({ kind: "none" });
  });

  it("opens the Source tab at a registry finding no screen holds, when told which file the registry is", () => {
    const reg = "docs/flows/screens.yaml";
    expect(targetOf({ ...d(""), line: 169 }, [], flows, reg)).toEqual({ kind: "source", line: 169 });
    expect(targetOf(d("screens.gone.layout[0]"), screens, flows, reg)).toEqual({ kind: "source" });
    expect(targetOf(d("screens.trip.timeline.layout[2]"), screens, flows, reg)).toMatchObject({ kind: "screen" });
    expect(targetOf(d("", "docs/flows/generated/screens.md"), screens, flows, reg)).toEqual({ kind: "none" });
  });

  it("marks the screens an error-level finding is about, and no others", () => {
    const err = (path: string): Diagnostic => ({ ...d(path), severity: "error" });
    const marked = screensWithErrors([err("screens.trip.timeline.layout[2]"), d("screens.trip.layout"), err("screens.gone"), err("")], screens);
    expect([...marked]).toEqual(["trip.timeline"]);
  });

  it("counts what core.fix clears", () => {
    expect(fixable([d("", "a", true), d("", "b"), d("", "c", true)])).toBe(2);
  });
});

describe("going to a finding", () => {
  const both = screen("trip.timeline", {
    formFactors: ["phone", "web"],
    layout: [region("a", "layout[0]")],
    layouts: { web: [region("b", "layouts.web[0]")] },
  });
  const every = screen("trip.timeline", {
    formFactors: ["phone", "web"],
    layout: [region("a", "layout[0]")],
    layouts: { phone: [region("p", "layouts.phone[0]")], web: [region("b", "layouts.web[0]")] },
  });

  it("shows a default-layout region on a form factor that draws the default layout", () => {
    expect(placeTarget(both, "web", { kind: "screen", screen: both.id, region: "layout[0]" })).toEqual({
      formFactor: "phone",
      region: "layout[0]",
    });
  });

  it("shows an override's region on its form factor", () => {
    expect(placeTarget(both, "phone", { kind: "screen", screen: both.id, region: "layouts.web[0]", formFactor: "web" })).toEqual({
      formFactor: "web",
      region: "layouts.web[0]",
    });
  });

  it("selects only the screen when every form factor overrides the default layout the region is in", () => {
    expect(placeTarget(every, "web", { kind: "screen", screen: every.id, region: "layout[0]" })).toEqual({ formFactor: "web" });
  });
});

describe("a new screen", () => {
  const pattern = String.raw`^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$`;
  const screens = [screen("trip.timeline")];

  it("needs an ID of the registry's form that no screen has, and a title", () => {
    expect(newScreenProblem({ id: "trip.map", title: "Map" }, screens, pattern)).toBeNull();
    expect(newScreenProblem({ id: "", title: "Map" }, screens, pattern)).toMatch(/Enter an ID/);
    // What the pattern refuses is said in words, never as the pattern itself.
    for (const id of ["map", "Trip.Map"]) {
      expect(newScreenProblem({ id, title: "Map" }, screens, pattern)).toBe(
        `${id} is not a screen ID. Use lower-case words joined with dots or hyphens, such as trip.timeline.`,
      );
    }
    expect(newScreenProblem({ id: "trip.timeline", title: "T" }, screens, pattern)).toMatch(/already/);
    expect(newScreenProblem({ id: "trip.map", title: " " }, screens, pattern)).toMatch(/title/);
  });
});

it("preserves every authored layout field when replacing a structured subtree", () => {
  const nested = region("grid", "layout[0].children[0]", {kind:"grid",columns:3,align:"center",justify:"end",padding:12,gap:0,position:{x:10,y:20,width:300,height:200},children:[
    region("row","layout[0].children[0].children[0]",{kind:"row",padding:4,gap:8})
  ]});
  const layout = [region("canvas","layout[0]",{kind:"freeform",children:[nested]})];
  expect(layoutValue(layout)).toEqual([{region:"canvas",kind:"freeform",children:[{
    region:"grid",kind:"grid",columns:3,align:"center",justify:"end",padding:12,gap:0,position:{x:10,y:20,width:300,height:200},children:[
      {region:"row",kind:"row",padding:4,gap:8}
    ]
  }]}]);
});


describe("source-valued layout copies", () => {
  it("uses string fallback for a constructor parameter missing from scalar metadata", () => {
    const source = layoutSourceValue([region("choose", "layout[0]", { kind: "action", params: { constructor: "plain" }, paramsSource: {} })]);
    expect(source).toContain("params: {constructor: plain}");
    expect(source).not.toContain("[native code]");
  });

  it("keeps ordinary layout names plain and ambiguous string values quoted", () => {
    const source = layoutSourceValue([region("app-bar", "layout[0]", { kind: "bar", label: "true", to: "null" })]);
    expect(source).toBe('[{region: app-bar, kind: bar, label: "true", to: "null"}]');
  });

  it("preserves large integer, boolean and quoted scalar literals in regions and navigation", () => {
    const params = { count: "9007199254740993", enabled: "true", literal: "20" };
    const paramsSource = { count: '!!int "9007199254740993"', enabled: '!!bool "true"', literal: '!!str "20"' };
    const layout = [region("root", "layout[0]", { kind: "nav", params, paramsSource,
      items: [{ label: "Home", to: "trip.timeline", params, paramsSource, requires: "", status: "", path: "layout[0].items[0]", line: 1 }],
    })];
    const source = layoutSourceValue(layout);
    for (const literal of Object.values(paramsSource)) expect(source.split(literal)).toHaveLength(3);
    expect(source).not.toContain("paramsSource");
    expect(layout[0]?.paramsSource).toEqual(paramsSource);
  });

  it("preserves nested children, list items and widget-set replacements with string fallback", () => {
    const params = { count: "20" };
    const paramsSource = { count: '!!int "20"' };
    const instance = region("instance", "layout[0].children[0]", { widget: "price-card", set: { choose: { to: "trip.timeline", params, paramsSource } } });
    const list = region("list", "layout[0].children[1]", { kind: "list", item: region("", "layout[0].children[1].item", { params, paramsSource }) });
    const fallback = region("fallback", "layout[0].children[2]", { params });
    const source = layoutSourceValue([region("root", "layout[0]", { kind: "column", children: [instance, list, fallback] })]);
    expect(source.split('!!int "20"')).toHaveLength(3);
    expect(source).toContain('count: "20"');
    expect(source).toContain('widget: price-card');
    expect(source).not.toContain("paramsSource");
  });
});

it("copies motion and state fields without pinning inherited widget values", () => {
  const definitionAction = { trigger: "hover", action: "toggle", line: 5 };
  const instanceAction = { trigger: "long-press", action: "set-state", state: "editing", line: 10 };
  const regionAction = { trigger: "tap", action: "set-state", state: "editing", transition: "@token:slide", line: 18 };
  const inherited = region("inherited", "layout[0]", {
    widget: "row", width: "180", status: "proposed", requires: "base-capability", on: [definitionAction], instanceProperties: {},
  });
  const instance = region("placed", "layout[1]", {
    widget: "row", width: "180", status: "proposed", requires: "base-capability", on: [definitionAction, instanceAction],
    instanceProperties: { in: ["editing"], on: [instanceAction], position: { x: 5, y: 6, width: 20, height: 30 } },
  });
  const action = region("open", "layout[2]", { kind: "action", to: "outline.detail", in: ["empty", "editing"], on: [regionAction], transition: "@token:push" });
  const navigation = region("tabs", "layout[3]", {
    kind: "tabs", items: [{ label: "Detail", to: "outline.detail", requires: "", status: "", path: "layout[3].items[0]", line: 20,
      on: [{ trigger: "focus", action: "reveal", target: "open", line: 20 }], transition: "@token:fade" }],
  });
  const layout = [inherited, instance, action, navigation];
  expect(layoutValue(layout)).toEqual([
    { region: "inherited", widget: "row" },
    { region: "placed", widget: "row", in: ["editing"], on: [{ trigger: "long-press", action: "set-state", state: "editing" }], position: { x: 5, y: 6, width: 20, height: 30 } },
    { region: "open", kind: "action", to: "outline.detail", in: ["empty", "editing"], on: [{ trigger: "tap", action: "set-state", state: "editing", transition: "@token:slide" }], transition: "@token:push" },
    { region: "tabs", kind: "tabs", items: [{ label: "Detail", to: "outline.detail", on: [{ trigger: "focus", action: "reveal", target: "open" }], transition: "@token:fade" }] },
  ]);
  const source = layoutSourceValue(layout);
  expect(source).toContain("long-press");
  expect(source).toContain("@token:push");
  expect(source).toContain("@token:fade");
  expect(source).not.toContain("hover");
  expect(source).not.toContain("base-capability");
  expect(source).not.toContain("line:");
});

it("copies authored story links without pinning a widget's inherited story ID", () => {
  const inherited = region("inherited", "layout[0]", { widget: "card", story: "components-card--default", instanceProperties: {} });
  const explicit = region("explicit", "layout[1]", { widget: "card", story: "components-card--compact", instanceProperties: { story: "components-card--compact" } });
  const regionLink = region("caption", "layout[2]", { story: "components-caption--default" });
  expect(layoutValue([inherited, explicit, regionLink])).toEqual([
    { region: "inherited", widget: "card" },
    { region: "explicit", widget: "card", story: "components-card--compact" },
    { region: "caption", kind: "text", story: "components-caption--default" },
  ]);
  expect(layoutSourceValue([inherited, explicit, regionLink])).not.toContain("components-card--default");
});

describe("yamlSource", () => {
  it("quotes only text YAML would read as something else", () => {
    expect(["plants.history", "due-plant", null, "true", "12", "Mark as watered", "a.1"].map(yamlSource)).toEqual(["plants.history", "due-plant", "null", '"true"', '"12"', '"Mark as watered"', '"a.1"']);
  });
});
