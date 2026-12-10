// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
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
  layout: [],
  layouts: {},
  edges: [],
  files: {},
  line: 1,
};

afterEach(() => render(null, document.body));

function mount(): { sets: [string, string, string | null][]; input: HTMLInputElement } {
  const sets: [string, string, string | null][] = [];
  render(
    h(Inspector, {
      screen,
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

  it("shows a part of an instance read-only", () => {
    show({ ...base, name: "pro/choose", inWidget: "price-card" });
    expect(document.querySelectorAll("input, select")).toHaveLength(3); // the screen's fields only
    expect(document.body.textContent).toContain("Part of an instance of widget price-card");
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
