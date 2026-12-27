// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import type { Model, Region, Screen } from "@c65llc/starboard-core";

import { Inspector } from "../../src/components/Inspector.tsx";
import { goTo, wantedField } from "../../src/screens/editor.ts";
import { forgetDrafts } from "../../src/drafts.ts";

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
    expect(document.querySelector<HTMLInputElement>('input[aria-label="Width"]')?.value).toBe("");
    const code = document.getElementById("property-Interactions-as-code") as HTMLTextAreaElement | null;
    expect(code?.value).toContain("long-press");
    expect(code?.value).not.toContain("hover");
    expect(code?.value).not.toContain("line");
    const groups = [...document.querySelectorAll("legend")].filter(legend => legend.textContent?.startsWith("Interaction "));
    expect(groups).toHaveLength(1);
    const inherit = document.querySelector<HTMLInputElement>('input[type="radio"][value="inherit"]');
    expect(inherit).not.toBeNull();
    if (!inherit) throw new Error("missing inherited status control");
    await act(() => inherit.click());
    expect(sets).toEqual([["layout[0]", "status", null]]);
  });

  it("exposes motion on a widget definition while keeping screen-state visibility out of the definition", () => {
    const region = { ...base, to: "trip.timeline", on: [{ trigger: "tap", action: "toggle", line: 1 }], transition: "@token:fade" };
    const widget = { id: "row", title: "Row", purpose: "", tokens: "", base: "", layout: [region], line: 1 };
    render(h(Inspector, { widget, region, kinds: ["section"], presentations: ["push"], screenIds: [], set: () => undefined }), document.body);
    expect((document.getElementById("property-Interactions-as-code") as HTMLTextAreaElement | null)?.value).toContain("toggle");
    expect([...document.querySelectorAll<HTMLInputElement>('input[aria-label="Transition"]')].map(input => input.value)).toEqual(["", "fade"]);
    expect([...document.querySelectorAll("summary")].map(summary => summary.textContent)).not.toContain("Shown in states");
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
  expect(document.body.textContent).toContain("Add parameter");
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

describe("the inspector's screen properties", () => {
  const model: Model = {
    screens: [screen, { ...screen, id: "trip.map", states: ["loading", "ready"] }], flows: [], areas: ["trip", "home"], idPattern: "", refPattern: "", flowIdPattern: "", flowKeys: [],
    kinds: [], presentations: ["push"], widgets: [], styleRoles: ["surface"], kindInfo: [],
    platforms: ["ios", "web"], formFactors: ["phone", "tablet"], triggers: ["hover", "tap"],
    actions: [{ action: "back", needs: "" }, { action: "navigate", needs: "to" }, { action: "reveal", needs: "target" }, { action: "set-state", needs: "state" }],
  };
  const both: Screen = { ...screen, platforms: ["ios", "web"], formFactors: ["phone", "tablet"], status: { ios: "shipped", web: "shipped" } };
  afterEach(() => forgetDrafts());

  function mountWith(shown: Screen, region: Region | null = null): [string, string, unknown][] {
    const sets: [string, string, unknown][] = [];
    render(h(Inspector, { model, screen: shown, region, kinds: [], presentations: ["push"], screenIds: ["trip.timeline", "trip.map"], transitions: ["fade"], set: (path, key, value) => void sets.push([path, key, value]) }), document.body);
    return sets;
  }
  function labelled<T extends HTMLElement>(name: string): T {
    const label = [...document.querySelectorAll("label")].find(l => (l.querySelector("span")?.textContent ?? l.textContent)?.trim() === name);
    const field = label?.querySelector<T>("input, select, textarea");
    if (!field) throw new Error(`no ${name}`);
    return field;
  }
  const choose = (name: string, value: string) => act(() => { const field = labelled<HTMLSelectElement>(name); field.value = value; field.dispatchEvent(new Event("change", { bubbles: true })); });
  const enter = (name: string, value: string) => act(() => {
    const field = labelled<HTMLInputElement>(name);
    field.value = value;
    field.dispatchEvent(new InputEvent("input", { bubbles: true }));
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
  const press = (name: string) => act(() => { const button = [...document.querySelectorAll("button")].find(b => (b.getAttribute("aria-label") ?? b.textContent) === name); if (!button) throw new Error(`no ${name}`); button.click(); });

  it("narrows the form factors by unchecking one, and widens them back to all of them", async () => {
    let sets = mountWith(both);
    await act(() => labelled<HTMLInputElement>("tablet").click());
    expect(sets).toEqual([["", "formFactors", ["phone"]]]);
    render(null, document.body);
    sets = mountWith({ ...both, properties: { formFactors: ["phone"] } });
    expect(labelled<HTMLInputElement>("phone").disabled).toBe(true);
    await act(() => labelled<HTMLInputElement>("tablet").click());
    expect(sets).toEqual([["", "formFactors", null]]);
  });

  it("splits the status by platform and changes one of them", async () => {
    let sets = mountWith(both);
    await choose("Status", "per-platform");
    expect(sets).toEqual([["", "status", { ios: "shipped", web: "shipped" }]]);
    sets = mountWith({ ...both, properties: { status: { ios: "shipped", web: "shipped" } } });
    await choose("Status on web", "proposed");
    expect(sets).toEqual([["", "status", { ios: "shipped", web: "proposed" }]]);
  });

  it("adds, renames, orders and removes states, refusing a name the file would not take", async () => {
    const sets = mountWith({ ...both, properties: { states: ["empty", "ready"] } });
    await enter("Add state", "Read only");
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("lowercase");
    await enter("Add state", "empty");
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("empty is already in the list.");
    expect(sets).toEqual([]);
    await enter("Add state", "read-only");
    await enter("State 1", "none");
    await press("Move ready up");
    await press("Remove empty");
    expect(sets).toEqual([
      ["", "states", ["empty", "ready", "read-only"]],
      ["", "states", ["none", "ready"]],
      ["", "states", ["ready", "empty"]],
      ["", "states", ["ready"]],
    ]);
  });

  it("gives each platform its own files, and drops the property with the last one", async () => {
    let sets = mountWith({ ...both, properties: { files: { ios: ["a.swift"] } } });
    const adders = [...document.querySelectorAll("fieldset")].filter(f => f.querySelector("legend")?.textContent === "Files on web");
    const add = adders[0]?.querySelector<HTMLInputElement>("input");
    if (!add) throw new Error("no web files");
    await act(() => { add.value = "a.tsx"; add.dispatchEvent(new InputEvent("input", { bubbles: true })); });
    await act(() => { add.dispatchEvent(new FocusEvent("blur")); });
    expect(sets).toEqual([["", "files", { ios: ["a.swift"], web: ["a.tsx"] }]]);
    sets = mountWith({ ...both, properties: { files: { ios: ["a.swift"] } } });
    await press("Remove a.swift");
    expect(sets).toEqual([["", "files", null]]);
  });

  it("gives one design for every form factor a path each, and removes the fidelity with the last design", async () => {
    let sets = mountWith({ ...both, properties: { comp: "all.png" } });
    await enter("Design for tablet", "tablet.png");
    expect(sets).toEqual([["", "comp", { phone: "all.png", tablet: "tablet.png" }]]);
    sets = mountWith({ ...both, properties: { comp: { phone: "p.png" }, fidelity: "matched" } });
    expect([...labelled<HTMLSelectElement>("Fidelity").options].map(o => o.value)).not.toContain("waived");
    await enter("Design for phone", "");
    expect(sets).toEqual([["", "fidelity", null], ["", "comp", null]]);
  });

  const region: Region = {
    name: "choose", kind: "action", label: "Choose", to: "", requires: "", status: "", platformNote: "", width: "",
    style: {}, widget: "", inWidget: "", set: {}, children: [], item: null, empty: null, items: [], path: "layout[0]", line: 1,
  };

  it("builds an interaction from menus, and saves it once it has the screen it leads to", async () => {
    const sets = mountWith(both, region);
    await press("Add interaction");
    expect(document.body.textContent).toContain("Not saved yet. Choose the screen it leads to.");
    expect(sets).toEqual([]);
    await choose("When", "hover");
    await choose("Screen", "trip.map");
    expect(sets).toEqual([["layout[0]", "on", [{ trigger: "hover", action: "navigate", to: "trip.map" }]]]);
  });

  it("keeps an unfinished interaction while another region is shown", async () => {
    mountWith(both, region);
    await press("Add interaction");
    await choose("When", "after");
    render(null, document.body);
    mountWith(both, { ...region, name: "other", path: "layout[1]" });
    expect(document.body.textContent).not.toContain("Not saved yet");
    render(null, document.body);
    mountWith(both, region);
    expect(labelled<HTMLSelectElement>("When").value).toBe("after");
    expect(document.body.textContent).toContain("Enter the delay");
  });

  it("holds back a kept interaction naming what is gone, and only that", async () => {
    let sets: [string, string, unknown][] = [];
    const on = [{ trigger: "tap", action: "navigate", to: "trip.old", line: 4 }];
    const show = (screens: Screen[], states: string[] = []) => {
      render(null, document.body);
      sets = [];
      render(h(Inspector, { model: { ...model, screens }, screen: { ...both, states }, region: { ...region, on }, kinds: [], presentations: ["push"], screenIds: [], transitions: [], set: (path, key, value) => void sets.push([path, key, value]) }), document.body);
    };
    const row = (at: number) => [...document.querySelectorAll(".inspector__interaction")][at];
    const pick = (at: number, name: string, value: string) => act(() => {
      const label = [...(row(at)?.querySelectorAll("label") ?? [])].find((l) => l.querySelector("span")?.textContent === name);
      const field = label?.querySelector("select");
      if (!field) throw new Error(`no ${name} in ${at}`);
      field.value = value;
      field.dispatchEvent(new Event("change", { bubbles: true }));
    });
    show(model.screens, ["empty"]);
    await press("Add interaction");
    await press("Add interaction");
    await press("Add interaction");
    await pick(1, "Screen", "trip.map");
    await pick(2, "Then", "set-state");
    await pick(2, "State", "empty");
    expect(sets).toEqual([]);

    show([screen]);
    expect(row(0)?.textContent).not.toContain("Not saved yet");
    expect(row(1)?.textContent).toContain("Not saved yet. The screen trip.map is no longer there. Choose another.");
    expect(row(2)?.textContent).toContain("Not saved yet. The state empty is no longer there. Choose another.");
    await pick(3, "Then", "back");
    await pick(1, "Screen", screen.id);
    expect(sets).toEqual([]);
    await press("Remove interaction 3");
    expect(sets).toEqual([["layout[0]", "on", [{ trigger: "tap", action: "navigate", to: "trip.old" }, { trigger: "tap", action: "navigate", to: screen.id }, { trigger: "tap", action: "back" }]]]);
  });

  it("holds back a kept interaction whose region is gone", async () => {
    mountWith({ ...both, layout: [region, { ...region, name: "panel", path: "layout[1]" }] }, region);
    await press("Add interaction");
    await press("Add interaction");
    await choose("Then", "reveal");
    await choose("Region", "panel");
    render(null, document.body);
    mountWith({ ...both, layout: [region] }, region);
    expect(document.body.textContent).toContain("Not saved yet. The region panel is no longer there. Choose another.");
  });

  it("changes, retimes and removes a saved interaction", async () => {
    const saved = { ...region, on: [{ trigger: "tap", action: "navigate", to: "trip.map", line: 4 }] };
    const sets = mountWith(both, saved);
    await choose("Opens in", "ready");
    await enter("Transition", "fade");
    await choose("Then", "back");
    await press("Remove interaction 1");
    expect(sets.map(([, , value]) => value)).toEqual([
      [{ trigger: "tap", action: "navigate", to: "trip.map", state: "ready" }],
      [{ trigger: "tap", action: "navigate", to: "trip.map", transition: "@token:fade" }],
      [{ trigger: "tap", action: "back" }],
      null,
    ]);
  });

  it("shows a region in some of the screen's states, and refuses a width the file would not take", async () => {
    const sets = mountWith({ ...both, states: ["empty", "ready"], properties: { states: ["empty", "ready"] } }, region);
    await act(() => labelled<HTMLInputElement>("empty").click());
    await enter("Width", "wide");
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("such as 1/3");
    await enter("Width", "1/3");
    expect(sets).toEqual([["layout[0]", "in", ["ready"]], ["layout[0]", "width", "1/3"]]);
  });

  it("edits a tab bar's entries in place", async () => {
    const tabs = { ...region, kind: "tabs", items: [{ label: "Home", to: "", requires: "", status: "", path: "layout[0].items[0]", line: 2 }] } as Region;
    const sets = mountWith(both, tabs);
    await enter("Entry label", "Trips");
    await choose("Goes to", "trip.map");
    expect(sets).toEqual([["layout[0].items[0]", "label", "Trips"], ["layout[0].items[0]", "to", "trip.map"]]);
  });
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

describe("the inspector's region name and transition", () => {
  const region = (name: string, path: string, more: Partial<Region> = {}): Region =>
    ({ name, kind: "text", label: "", to: "", requires: "", status: "", path, line: 1, children: [], items: [], item: null, set: {}, style: {}, params: {}, ...more }) as unknown as Region;
  const layout = [region("water", "layout[0]"), region("history", "layout[1]", { to: "trip.detail" })];
  const draw = async (more: Record<string, unknown> = {}) => {
    const calls: unknown[][] = [];
    await act(() => {
      render(
        h(Inspector, {
          screen: { ...screen, layout },
          region: layout[1] ?? null,
          kinds: ["text"],
          presentations: ["push"],
          screenIds: ["trip.detail"],
          transitions: ["step", "sheet-enter"],
          set: (...args: unknown[]) => void calls.push(["set", ...args]),
          renameRegion: (...args: unknown[]) => void calls.push(["rename", ...args]),
          ...more,
        }),
        document.body,
      );
    });
    return calls;
  };
  const field = (label: string) => {
    const input = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
    if (!input) throw new Error(`no ${label} field`);
    return input;
  };
  const type = (label: string, value: string) =>
    act(() => {
      const input = field(label);
      input.value = value;
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
  const press = (name: string) => act(() => [...document.querySelectorAll("button")].find((b) => b.textContent === name)?.click());

  it("renames through the project, and refuses a name the layout already has, offering a free one", async () => {
    const calls = await draw();
    await type("Name", "Water");
    expect(calls).toEqual([]);
    expect(document.body.textContent).toContain("This layout already has a region called water.");
    await press("Use water-2");
    expect(calls).toEqual([["rename", "layout[1]", "water-2"]]);
  });

  it("refuses a transition the design system does not have, offering the ones meant", async () => {
    const calls = await draw();
    await type("Transition", "stp");
    expect(document.body.textContent).toContain("The design system has no transition called stp.");
    await press("Use step");
    expect(calls).toEqual([["set", "layout[1]", "transition", "@token:step"]]);
  });

  it("goes to the field a chosen finding is about, in its fold", async () => {
    await draw();
    await act(() => goTo({ kind: "screen", screen: "trip.timeline", region: "layout[1]", field: "Transition" }));
    expect(document.activeElement).toBe(field("Transition"));
    expect(field("Transition").closest("details")?.open).toBe(true);
    expect(wantedField.value).toBeNull();
  });
});

it("can restore a rejected destination without writing a replacement", () => {
  const writes: unknown[] = [];
  const region: Region = {
    name: "choose", kind: "action", label: "Choose", to: "trip.timeline", requires: "", status: "", platformNote: "", width: "",
    style: {}, widget: "", inWidget: "", set: {}, children: [], item: null, empty: null, items: [], path: "layout[0]", line: 1,
  };
  render(h(Inspector, { screen, region, kinds: ["action"], presentations: ["push"], screenIds: ["trip.timeline"],
    set: (...args) => void writes.push(args) }), document.body);
  const link = document.querySelector<HTMLInputElement>('input[list="inspector-screen-ids"]');
  if (!link) throw new Error("Missing Navigates to field");
  act(() => {
    link.value = "unknown.screen";
    link.dispatchEvent(new Event("input", { bubbles: true }));
    link.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  expect(link.getAttribute("aria-invalid")).toBe("true");
  expect(document.body.textContent).toContain("Destination not saved");
  const restore = [...document.querySelectorAll("button")].find(b => b.textContent === "Restore trip.timeline");
  expect(restore).toBeDefined();
  act(() => restore?.click());
  expect(link.value).toBe("trip.timeline");
  expect(link.hasAttribute("aria-invalid")).toBe(false);
  expect(writes).toEqual([]);
});
