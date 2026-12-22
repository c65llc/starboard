// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The library's sections and search (src/screens/library.ts): what the
// screen editor's sidebar offers to place (@ruling:chrome-library).

import type { Region, Widget } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import {
  canLinkWidgetTokens,
  countRegions,
  declaredWidgets,
  filterLibrary,
  insertValue,
  itemMatches,
  KIND_GROUPS,
  librarySections,
  NO_WIDGETS_NOTE,
  NO_WIDGETS_NOTE_WITH_NEW,
  placeName,
  sectionCount,
} from "../../src/screens/library.ts";
import type { LibrarySection } from "../../src/screens/library.ts";

const KINDS = [
  "accordion",
  "action",
  "banner",
  "bar",
  "card",
  "carousel",
  "column",
  "disclosure",
  "divider",
  "field",
  "footer",
  "form",
  "freeform",
  "grid",
  "header",
  "list",
  "map",
  "media",
  "menu",
  "nav",
  "overlay",
  "popover",
  "primary-action",
  "row",
  "scroll",
  "section",
  "sidebar",
  "spacer",
  "split",
  "tab-group",
  "tabs",
  "text",
  "wrap",
];

function region(kind: string, more: Partial<Region> = {}): Region {
  return {
    name: kind, kind, label: "", to: "", requires: "", status: "", platformNote: "", width: "", style: {}, widget: "", inWidget: "",
    set: {}, children: [], item: null, empty: null, items: [], path: "layout[0]", line: 1, ...more,
  };
}

function widget(id: string, more: Partial<Widget> = {}, root: Region = region("section", { children: [region("header"), region("primary-action")] })): Widget {
  return { id, title: id.replace(/-/g, " "), purpose: `The ${id}.`, tokens: "", base: "", layout: [root], line: 1, ...more };
}

const contract = (widgets: string[]) =>
  JSON.stringify({
    version: 1,
    tokens: {
      accent: { type: "color", value: "#000" },
      ...Object.fromEntries(widgets.map((w, i) => [`${w}-part-${i}`, { type: "color", value: "#111", widget: w }])),
    },
  });

const names = (s: LibrarySection | undefined) => s?.groups.map((g) => [g.label, g.items.map((i) => i.name)]);

describe("KIND_GROUPS", () => {
  it("groups every kind the registry has once, and only those", () => {
    const grouped = KIND_GROUPS.flatMap((g) => g.kinds.map(([k]) => k));
    expect([...grouped].sort()).toEqual(KINDS);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(KIND_GROUPS.map((g) => g.label)).toEqual(["Layout", "Navigation", "Content", "Controls"]);
  });
});

describe("librarySections", () => {
  it("is Widgets, then Regions grouped by KIND_GROUPS", () => {
    const [widgets, regions] = librarySections({ kinds: KINDS, widgets: [] });
    expect(widgets?.label).toBe("Widgets");
    expect(sectionCount(widgets as LibrarySection)).toBe(0);
    expect(regions?.label).toBe("Regions");
    expect(names(regions)?.map(([g]) => g)).toEqual(["Layout", "Navigation", "Content", "Controls"]);
    expect(sectionCount(regions as LibrarySection)).toBe(33);
    const text = regions?.groups[2]?.items.find((i) => i.name === "text");
    expect(text).toMatchObject({ key: "kind:text", place: { kind: "text" }, source: "Built-in", regions: 1, description: "A line or paragraph of text." });
  });

  it("puts a kind no group knows under Other, and leaves out kinds the registry lacks", () => {
    const [, regions] = librarySections({ kinds: ["text", "sparkline"], widgets: [] });
    expect(names(regions)).toEqual([
      ["Content", ["text"]],
      ["Other", ["sparkline"]],
    ]);
  });

  it("puts widgets linked to Airframe tokens apart from the project's own, in file order, with their region counts", () => {
    const ws = [widget("price-card"), widget("toolbar", { tokens: "toolbar" }), widget("search-bar", {}, region("row", { children: [region("field"), region("action")] }))];
    const [widgets] = librarySections({ kinds: KINDS, widgets: ws });
    expect(names(widgets)).toEqual([
      ["Airframe", ["toolbar"]],
      ["Project", ["price-card", "search-bar"]],
    ]);
    const toolbar = widgets?.groups[0]?.items[0];
    expect(toolbar).toMatchObject({ key: "widget:toolbar", place: { kind: "section", widget: "toolbar" }, source: "Airframe", badge: "Airframe", regions: 3 });
    expect(widgets?.groups[1]?.items[1]?.regions).toBe(3);
  });

  it("names the only group Project widgets when none is linked", () => {
    const [widgets] = librarySections({ kinds: KINDS, widgets: [widget("price-card")] });
    expect(names(widgets)).toEqual([["Project widgets", ["price-card"]]]);
  });

  it("puts the extended base's widgets in a group of their own, after the project's, read-only and badged with the base", () => {
    const ws = [
      widget("price-card"),
      widget("toolbar", { tokens: "toolbar" }),
      widget("app-header", { base: "shell" }),
      widget("tab-bar", { base: "shell", tokens: "tab-bar", purpose: "" }),
    ];
    const [widgets] = librarySections({ kinds: KINDS, widgets: ws }, contract(["app-header"]));
    expect(names(widgets)).toEqual([
      ["Airframe", ["toolbar"]],
      ["Project", ["price-card"]],
      ["Base · shell", ["app-header", "tab-bar"]],
    ]);
    const header = widgets?.groups[2]?.items[0];
    expect(header).toMatchObject({ key: "widget:app-header", place: { kind: "section", widget: "app-header" }, source: "Base", badge: "shell", regions: 3 });
    expect(header?.description).toBe("The app-header. From base shell, which starboard.yaml extends: place it here, and change it in the base.");
    expect(widgets?.groups[2]?.items[1]?.description).toBe("From base shell, which starboard.yaml extends: place it here, and change it in the base.");
    expect(widgets?.note).toBe("");
  });

  it("names the project's group Project beside a base's, and shows a base's widgets alone", () => {
    const [both] = librarySections({ kinds: KINDS, widgets: [widget("price-card"), widget("app-header", { base: "shell" })] });
    expect(names(both)?.map(([g]) => g)).toEqual(["Project", "Base · shell"]);
    const [alone] = librarySections({ kinds: KINDS, widgets: [widget("app-header", { base: "shell" })] });
    expect(names(alone)).toEqual([["Base · shell", ["app-header"]]]);
    expect(alone?.note).toBe("");
  });

  it("marks a widget the contract declared tokens for but that is not linked, and notes token sets with no widget to place", () => {
    const [widgets] = librarySections({ kinds: KINDS, widgets: [widget("price-card"), widget("toolbar", { tokens: "toolbar" })] }, contract(["price-card", "toolbar", "chip", "avatar"]));
    const price = widgets?.groups[1]?.items[0];
    expect(price?.badge).toBe("Not linked");
    expect(price?.source).toBe("Project");
    expect(price?.description).toContain("Choose Link to Tokens");
    expect(widgets?.note).toBe("The design system also declares tokens for avatar, chip, with no widget in screens.yaml to place.");
  });
});

describe("declaredWidgets", () => {
  it("reads each token's widget from a contract", () => {
    expect([...declaredWidgets(contract(["a", "b", "a"]))].sort()).toEqual(["a", "b"]);
  });

  it("declares none for no contract, text that is not JSON, or JSON without tokens", () => {
    expect(declaredWidgets(undefined).size).toBe(0);
    expect(declaredWidgets("{nope").size).toBe(0);
    expect(declaredWidgets("null").size).toBe(0);
    expect(declaredWidgets('{"tokens": 3}').size).toBe(0);
  });
});

describe("search", () => {
  const sections = librarySections(
    {
      kinds: KINDS,
      widgets: [
        widget("price-card", { title: "Price card", purpose: "A plan's price and the button to choose it." }),
        widget("toolbar", { tokens: "toolbar" }),
        widget("app-header", { base: "shell" }),
      ],
    },
  );
  const found = (q: string) => filterLibrary(sections, q).flatMap((s) => s.groups.flatMap((g) => g.items.map((i) => i.name)));

  it("matches the name, title, kind, description and source, every word in any order, ignoring case", () => {
    expect(found("PRICE")).toEqual(["price-card"]);
    expect(found("button choose")).toEqual(["price-card"]);
    expect(found("airframe")).toEqual(["toolbar"]);
    expect(found("built-in action")).toEqual(["action", "primary-action"]);
    expect(found("widget")).toEqual(["toolbar", "price-card", "app-header"]);
    expect(found("shell")).toEqual(["app-header"]);
    expect(found("base")).toEqual(["app-header"]);
    expect(found("sidebar")).toEqual(["sidebar", "nav"]);
  });

  it("keeps everything for an empty query, and drops groups left empty and the note otherwise", () => {
    expect(filterLibrary(sections, "  ")).toBe(sections);
    const only = filterLibrary(sections, "toolbar widget");
    expect(only[0]?.groups.map((g) => g.label)).toEqual(["Airframe"]);
    expect(only[1]?.groups).toEqual([]);
    expect(only[0]?.note).toBe("");
  });

  it("itemMatches takes a query of no words as a match", () => {
    const item = sections[1]?.groups[0]?.items[0];
    expect(item && itemMatches(item, "")).toBe(true);
  });
});

describe("what an item places", () => {
  it("is a region of its kind, or an instance of its widget, named as asked", () => {
    expect(insertValue({ kind: "text" }, "text-2")).toEqual({ region: "text-2", kind: "text" });
    expect(insertValue({ kind: "section", widget: "price-card" }, "price-card")).toEqual({ region: "price-card", widget: "price-card" });
    expect(placeName({ kind: "section", widget: "price-card" })).toBe("price-card");
    expect(placeName({ kind: "text" })).toBe("text");
  });

  it("countRegions counts children and a list's item", () => {
    expect(countRegions(region("list", { item: region("card") }))).toBe(2);
    expect(countRegions(region("column", { children: [region("row", { children: [region("text"), region("text")] })] }))).toBe(4);
  });
});

it("offers token linking only for owned unlinked definitions with declared tokens", () => {
  expect(canLinkWidgetTokens(widget("card"), contract(["card"]))).toBe(true);
  expect(canLinkWidgetTokens(widget("card", {base: "base"}), contract(["card"]))).toBe(false);
  expect(canLinkWidgetTokens(widget("card", {tokens: "card"}), contract(["card"]))).toBe(false);
  expect(canLinkWidgetTokens(widget("card"), contract(["other"]))).toBe(false);
  expect(canLinkWidgetTokens(widget("card"))).toBe(false);
});

describe("the Widgets note of a project with none", () => {
  it("should point to screens.yaml, with a variant naming New widget for where the library shows it", () => {
    const [widgets] = librarySections({ kinds: KINDS, widgets: [] });
    expect(widgets?.note).toBe(NO_WIDGETS_NOTE);
    expect(NO_WIDGETS_NOTE_WITH_NEW).toContain("New widget");
  });
});
