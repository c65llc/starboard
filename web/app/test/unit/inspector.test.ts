// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import type { Region, Screen } from "@c65llc/starboard-core";

import { Inspector } from "../../src/components/Inspector.tsx";

const screen: Screen = {
  id: "trip.timeline",
  title: "Timeline",
  area: "trip",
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
};

afterEach(() => render(null, document.body));

function mount(liveDraft = false): { sets: [string, string, string | null][]; input: HTMLInputElement } {
  const sets: [string, string, string | null][] = [];
  render(
    h(Inspector, {
      screen,
      liveDraft,
      region: null,
      kinds: [],
      presentations: ["push"],
      screenIds: [],
      set: (path: string, key: string, value: string | null) => void sets.push([path, key, value]),
    }),
    document.body,
  );
  const label = [...document.querySelectorAll("label")].find((l) => l.textContent?.startsWith("Title"));
  const input = label?.querySelector("input");
  if (!input) throw new Error("no Title field");
  return { sets, input };
}

describe("the inspector's text fields", () => {
  it("stages focused desktop text immediately and lets the user restore the original value", () => {
    const { sets, input } = mount(true);
    input.focus();
    for (const value of ["My timeline ", "Timeline"]) {
      input.value = value;
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    }
    expect(document.activeElement).toBe(input);
    expect(sets).toEqual([["", "title", "My timeline"], ["", "title", "Timeline"]]);
  });

  it("stages a cleared live title so saving cannot use the previous input", () => {
    const { sets, input } = mount(true);
    input.focus();
    for (const value of ["Unsaved title", "   "]) {
      input.value = value;
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    }
    expect(sets).toEqual([["", "title", "Unsaved title"], ["", "title", ""]]);
  });

  it("keeps a native undo change local while focused, then commits on blur", () => {
    const {sets,input} = mount();
    input.focus();
    input.value = "Timeline n";
    input.dispatchEvent(new Event("change", {bubbles:true}));
    expect(sets).toEqual([]);
    input.blur();
    expect(sets).toEqual([["","title","Timeline n"]]);
  });

  it("commit once on Enter, not again when the field then loses focus", () => {
    const { sets, input } = mount();
    input.value = "Days";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    // Leaving the field: the browser's change event, the value still not the prop's.
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(sets).toEqual([["", "title", "Days"]]);
  });

  it("commit again when the value is typed again after a commit", () => {
    const { sets, input } = mount();
    input.value = "Days";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    input.value = "Days";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(sets).toEqual([
      ["", "title", "Days"],
      ["", "title", "Days"],
    ]);
  });

  it("commit again on a second Enter when the first edit was refused (the value came back unchanged)", () => {
    const { sets, input } = mount();
    input.value = "Days";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(sets).toEqual([
      ["", "title", "Days"],
      ["", "title", "Days"],
    ]);
  });
});

describe("the inspector on a widget instance", () => {
  const base: Region = {
    name: "pro",
    kind: "section",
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
    path: "layout[0]",
    line: 1,
  };
  const show = (region: Region) =>
    render(h(Inspector, { screen, region, kinds: ["section"], presentations: ["push"], screenIds: [], set: () => undefined }), document.body);
  const fields = () => [...document.querySelectorAll("label")].map((l) => l.textContent?.trim().split(/\s/)[0]);

  it("offers only the fields an instance may set, and says where its kind, labels and links come from", () => {
    show({ ...base, widget: "price-card" });
    expect(fields()).not.toContain("Kind");
    expect(fields()).not.toContain("Label");
    expect(fields()).toContain("Name");
    expect(document.body.textContent).toContain("An instance of widget price-card");
  });

  it("lets a list template acquire a name and restore its optional default", () => {
    const sets: [string, string, unknown][] = [];
    const mountName = (name: string) => {
      render(null, document.body);
      render(h(Inspector, { screen, region: { ...base, name, path: `${base.path}.item` }, kinds: ["section"], presentations: ["push"], screenIds: [], set: (path, key, value) => { sets.push([path, key, value]); } }), document.body);
      return document.querySelector<HTMLInputElement>('input[aria-label="Name"]');
    };
    let input = mountName("");
    expect(input).not.toBeNull();
    if (!input) throw new Error("no Name field");
    input.focus();
    input.value = "details";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(sets).toEqual([[`${base.path}.item`, "region", "details"]]);
    input = mountName("details");
    if (!input) throw new Error("no Name field");
    expect(input.required).toBe(false);
    input.focus();
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(sets.at(-1)).toEqual([`${base.path}.item`, "region", null]);
  });

  it("keeps ordinary region names required", () => {
    show(base);
    expect(document.querySelector<HTMLInputElement>('input[aria-label="Name"]')?.required).toBe(true);
  });

  it("edits only authored instance actions and clears an inherited status override", async () => {
    const sets: [string, string, unknown][] = [];
    const inherited = { trigger: "hover", action: "toggle", line: 1 };
    const own = { trigger: "long-press", action: "set-state", state: "editing", line: 2 };
    const region = { ...base, widget: "row", requires: "base-capability", width: "180", status: "shipped", on: [inherited, own], instanceProperties: { status: "shipped", on: [own] } };
    render(h(Inspector, { screen, region, kinds: ["section"], presentations: ["push"], screenIds: [], set: (path, key, value) => void sets.push([path, key, value]) }), document.body);
    expect(document.querySelector<HTMLInputElement>('input[aria-label="Requires capability"]')?.value).toBe("");
    expect(document.getElementById("property-Width") as HTMLInputElement).toHaveProperty("value", "");
    const interactions = document.getElementById("property-Interactions") as HTMLTextAreaElement | null;
    expect(interactions?.value).toContain("long-press");
    expect(interactions?.value).not.toContain("hover");
    expect(interactions?.value).not.toContain("line");
    expect(document.getElementById("property-Transition-token")).toBeNull();
    const inherit = document.querySelector<HTMLInputElement>('input[type="radio"][value="inherit"]');
    expect(inherit).not.toBeNull();
    if (!inherit) throw new Error("missing inherited status control");
    await act(() => inherit.click());
    expect(sets).toEqual([["layout[0]", "status", null]]);
  });

  it("exposes motion on a widget definition while keeping screen-state visibility out of the definition", () => {
    const region = { ...base, on: [{ trigger: "tap", action: "toggle", line: 1 }], transition: "@token:fade" };
    const widget = { id: "row", title: "Row", purpose: "", tokens: "", base: "", layout: [region], line: 1 };
    render(h(Inspector, { widget, region, kinds: ["section"], presentations: ["push"], screenIds: [], set: () => undefined }), document.body);
    expect((document.getElementById("property-Interactions") as HTMLTextAreaElement | null)?.value).toContain("toggle");
    expect((document.getElementById("property-Transition-token") as HTMLInputElement | null)?.value).toBe("@token:fade");
    expect(document.getElementById("property-Visible-in-states")).toBeNull();
  });

  it("shows a part of an instance read-only", () => {
    show({ ...base, name: "pro/choose", inWidget: "price-card" });
    const part = document.querySelector('[aria-label="Region · pro/choose"]');
    expect(part).not.toBeNull();
    expect(part?.querySelectorAll("input, select, textarea")).toHaveLength(0); // the widget part stays read-only; screen properties remain editable
    expect(document.body.textContent).toContain("Part of an instance of widget price-card");
  });

  it("says an instance of an extended base's widget, and its parts, come from the base", () => {
    const bases = new Map([["app-header", "shell"]]);
    const showIn = (region: Region) =>
      render(h(Inspector, { screen, region, kinds: ["section"], presentations: ["push"], screenIds: [], bases, set: () => undefined }), document.body);
    showIn({ ...base, widget: "app-header" });
    expect(document.body.textContent).toContain("An instance of widget app-header, from base shell");
    expect(fields()).not.toContain("Kind");
    showIn({ ...base, name: "pro/title", inWidget: "app-header" });
    expect(document.body.textContent).toContain("Part of an instance of widget app-header, from base shell. Change the widget in the base.");
    showIn({ ...base, widget: "price-card" });
    expect(document.body.textContent).toContain("An instance of widget price-card: its kind");
  });
});

describe("the inspector's grid columns", () => {
  const grid: Region = {
    name: "albums", kind: "grid", label: "", to: "", requires: "", status: "", platformNote: "", width: "",
    style: {}, widget: "", inWidget: "", set: {}, children: [], item: null, empty: null, items: [], path: "layout[0]", line: 3,
  };

  function mountRegion(region: Region): { sets: [string, string, string | number | null][] } {
    const sets: [string, string, string | number | null][] = [];
    render(
      h(Inspector, {
        screen,
        region,
        kinds: ["grid", "text"],
        presentations: ["push"],
        screenIds: [],
        set: (path: string, key: string, value: string | number | null) => void sets.push([path, key, value]),
      }),
      document.body,
    );
    return { sets };
  }

  const columnsSelect = () =>
    [...document.querySelectorAll("label")].find((l) => l.textContent?.startsWith("Columns"))?.querySelector("select") ?? null;

  it("shows a grid's columns, 2 when unset, and sets them as a number", () => {
    const { sets } = mountRegion(grid);
    const select = columnsSelect();
    expect(select?.value).toBe("2");
    if (!select) throw new Error("no Columns field");
    select.value = "4";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(sets).toEqual([["layout[0]", "columns", 4]]);
  });

  it("shows the columns written, and none for another kind", () => {
    mountRegion({ ...grid, columns: 3 });
    expect(columnsSelect()?.value).toBe("3");
    render(null, document.body);
    mountRegion({ ...grid, kind: "text" });
    expect(columnsSelect()).toBeNull();
  });
});

describe("the inspector's container layout and position", () => {
  const base: Region = {
    name: "toolbar", kind: "row", label: "", to: "", requires: "", status: "", platformNote: "", width: "",
    style: {}, widget: "", inWidget: "", set: {}, children: [], item: null, empty: null, items: [], path: "layout[0]", line: 3,
  };

  function mountRegion(region: Region): [string, string, string | number | null][] {
    const sets: [string, string, string | number | null][] = [];
    render(
      h(Inspector, {
        screen, region, kinds: ["row"], presentations: ["push"], screenIds: [],
        set: (path: string, key: string, value: string | number | null) => void sets.push([path, key, value]),
      }),
      document.body,
    );
    return sets;
  }
  const field = (label: string) => [...document.querySelectorAll("label")].find((l) => l.querySelector("span")?.textContent === label);
  const select = (label: string) => field(label)?.querySelector("select") ?? null;
  const input = (label: string) => field(label)?.querySelector("input") ?? null;
  const type = (el: HTMLInputElement | null, v: string) => {
    if (!el) throw new Error("no field");
    el.value = v;
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  };
  const choose = (el: HTMLSelectElement | null, v: string) => {
    if (!el) throw new Error("no field");
    el.value = v;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };

  it("sets align and justify, and removes them at their defaults", () => {
    const sets = mountRegion({ ...base, align: "center" });
    expect(select("Align")?.value).toBe("center");
    expect(select("Justify")?.value).toBe("start");
    choose(select("Justify"), "space-between");
    choose(select("Align"), "stretch");
    expect(sets).toEqual([
      ["layout[0]", "justify", "space-between"],
      ["layout[0]", "align", null],
    ]);
  });

  it("sets padding and gap as numbers, empties them to null, and ignores what is not pixels", () => {
    const sets = mountRegion({ ...base, padding: 8 });
    expect(input("Padding")?.value).toBe("8");
    type(input("Padding"), "16");
    type(input("Gap"), "0");
    type(input("Gap"), "1.5");
    type(input("Padding"), "");
    expect(sets).toEqual([
      ["layout[0]", "padding", 16],
      ["layout[0]", "gap", 0],
      ["layout[0]", "padding", null],
    ]);
  });

  it("offers no layout fields for a leaf, and align only where it applies", () => {
    mountRegion({ ...base, kind: "text" });
    expect(select("Align")).toBeNull();
    expect(input("Padding")).toBeNull();
    render(null, document.body);
    mountRegion({ ...base, kind: "grid" });
    expect(select("Align")).toBeNull();
    expect(input("Padding")).not.toBeNull();
  });

  it("clears an explicit freeform position through the optional-property transaction", () => {
    const sets = mountRegion({ ...base, kind: "text", position: { x: 4, y: 8 } });
    const clear = [...document.querySelectorAll("button")].find(button => button.textContent === "Clear position");
    expect(clear).toBeDefined();
    clear?.click();
    expect(sets).toEqual([["layout[0]", "position", null]]);
  });

  it("edits a freeform child's position by its keys", () => {
    const sets = mountRegion({ ...base, kind: "text", position: { x: 4, y: 8 } });
    expect(input("X")?.value).toBe("4");
    expect(input("Width")?.value).toBe("");
    type(input("Y"), "20");
    type(input("Width"), "120");
    type(input("Width"), "0");
    type(input("X"), "");
    expect(sets).toEqual([
      ["layout[0]", "position.y", 20],
      ["layout[0]", "position.width", 120],
    ]);
  });
});


it("offers dedicated parameter drafts on directly editable linked regions", () => {
  const sourceEdits: [string, string, string][] = [];
  const region: Region = {
    name: "choose", kind: "action", label: "Choose", to: "trip.timeline", requires: "", status: "", platformNote: "", width: "",
    style: {}, widget: "", inWidget: "", set: {}, children: [], item: null, empty: null, items: [], path: "layout[0]", line: 1,
    params: { count: "20" }, paramsSource: { count: '!!int "20"' },
  };
  render(h(Inspector, { screen, region, kinds: ["action"], presentations: ["push"], screenIds: ["trip.timeline"], set: () => undefined,
    setSource: (path, key, source) => { sourceEdits.push([path, key, source]); }, previewSource: async () => undefined, sourceVersion: {},
  }), document.body);
  expect(document.querySelector<HTMLInputElement>('input[aria-label="Parameter 1 value"]')?.value).toBe("20");
  expect(document.body.textContent).toContain("Preview parameters");
  const link = document.querySelector<HTMLInputElement>('input[list="inspector-screen-ids"]');
  if (!link) throw new Error("Missing Navigates to field");
  link.value = "";
  link.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  expect(sourceEdits).toEqual([["layout[0]", "to", "null"]]);
  render(h(Inspector, { screen, region: { ...region, inWidget: "shared-action" }, kinds: ["action"], presentations: ["push"], screenIds: [], set: () => undefined,
    setSource: () => undefined, previewSource: async () => undefined,
  }), document.body);
  expect(document.querySelector('input[aria-label="Parameter 1 value"]')).toBeNull();
});

it("edits authored screen form factors through the existing property transaction", async () => {
  const sets: [string, string, unknown][] = [];
  render(h(Inspector, { screen: { ...screen, properties: { formFactors: ["phone"] } }, region: null, kinds: [], presentations: ["push"], screenIds: [], set: (path, key, value) => void sets.push([path, key, value]) }), document.body);
  const field = document.getElementById("property-Form-factors") as HTMLTextAreaElement | null;
  expect(field?.value).toContain("phone");
  if (!field) throw new Error("missing authored form factors");
  await act(() => { field.value = '["phone","tablet"]'; field.dispatchEvent(new Event("input", { bubbles: true })); });
  const apply = [...document.querySelectorAll("button")].find(button => button.textContent === "Apply Form factors");
  expect(apply).toBeDefined();
  await act(() => apply?.click());
  expect(sets).toEqual([["", "formFactors", ["phone", "tablet"]]]);
});

it("edits a widget's story and distinguishes an inherited instance story from its authored override", () => {
  const region: Region = {
    name: "card", kind: "section", label: "", to: "", requires: "", status: "", platformNote: "",
    width: "", style: {}, widget: "card", inWidget: "", set: {}, children: [], item: null, empty: null, items: [],
    path: "layout[0]", line: 1, story: "components-card--default", instanceProperties: {},
  };
  const sets: [string, string, unknown][] = [];
  const common = { kinds: ["section"], presentations: ["push"], screenIds: [], set: (path: string, key: string, value: unknown) => void sets.push([path, key, value]) };
  render(h(Inspector, { ...common, widget: { id: "card", title: "Card", purpose: "", tokens: "", base: "", layout: [], line: 1, story: "components-card--default" }, region: null }), document.body);
  const widgetStory = document.querySelector<HTMLInputElement>('input[aria-label="Widget story"]');
  expect(widgetStory?.value).toBe("components-card--default");
  if (!widgetStory) throw new Error("Missing widget story input");
  widgetStory.value = "components-card--wide";
  widgetStory.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  expect(sets).toEqual([["", "story", "components-card--wide"]]);
  render(null, document.body);
  render(h(Inspector, { ...common, screen, region }), document.body);
  const instanceStory = document.querySelector<HTMLInputElement>('input[aria-label="Region story"]');
  expect(instanceStory?.value).toBe("");
  expect(document.body.textContent).toContain("Inherited story: components-card--default");
  if (!instanceStory) throw new Error("Missing region story input");
  instanceStory.value = "components-card--compact";
  instanceStory.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  expect(sets.at(-1)).toEqual(["layout[0]", "story", "components-card--compact"]);
  render(null,document.body);
  render(h(Inspector,{...common,screen,region:{...region, inWidget:"card", story:"components-text--caption"}}),document.body);
  expect(document.body.textContent).toContain("Storybook story: components-text--caption");
  expect(document.querySelector('input[aria-label="Region story"]')).toBeNull();
});
