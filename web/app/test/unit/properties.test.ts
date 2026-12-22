// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import type { Model, Region, Screen } from "@c65llc/starboard-core";
import { parseProperty } from "../../src/components/PropertyField.tsx";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { RegionProperties } from "../../src/components/RegionProperties.tsx";
import { ScreenProperties } from "../../src/components/ScreenProperties.tsx";
import { countDrafts, forgetDrafts, keepDraft } from "../../src/drafts.ts";
import { app } from "../../src/store.ts";
import { compOn, compWith, regionIdentity } from "../../src/screens/properties.ts";

describe("outliner shared/platform property values", () => {
  it("keeps explicit maps and arrays typed and clears empty optional fields", () => {
    expect(parseProperty('{"macos":"proposed","android":"shipped"}', "status")).toEqual({ value: { macos: "proposed", android: "shipped" } });
    expect(parseProperty('["empty","editing"]', "strings")).toEqual({ value: ["empty", "editing"] });
    expect(parseProperty("", "strings")).toEqual({ value: null });
    expect(parseProperty("240", "width")).toEqual({ value: 240 });
    expect(parseProperty("1/3", "width")).toEqual({ value: "1/3" });
  });
  it("rejects malformed or wrongly typed data before a source edit is dispatched", () => {
    for (const [text, kind] of [["{", "status"], ['[1]', "strings"], ['{"macos":"wrong"}', "status"], ['{"macos":"file.swift"}', "files"], ["-1", "width"]] as const) {
      expect(parseProperty(text, kind)).toHaveProperty("problem");
    }
  });
});


it("preserves Figma comp objects alongside legacy form-factor paths", () => {
  const value = { phone: { figma: "https://www.figma.com/design/ExampleKey/Plans?node-id=1-2", file: "comps/phone.png", version: "123" }, "web-wide": "comps/desktop.png" };
  expect(parseProperty(JSON.stringify(value), "comp")).toEqual({ value });
  for (const source of [
    { figma: "", file: "comps/phone.png" },
    { figma: "example", file: "comps/phone.png", version: 123 },
    { figma: "example", file: "comps/phone.png", token: "forbidden" },
    { figma: "example", file: "../phone.png" },
  ]) expect(parseProperty(JSON.stringify({ phone: source }), "comp")).toHaveProperty("problem");
});

it("preserves Penpot comp metadata, refusing mixed provider objects", () => {
  const value = {phone: {penpot:"https://design.penpot.app/#/workspace?file-id=example", file:"comps/phone.png", version:"123"}, "web-wide":"comps/web.png"};
  expect(parseProperty(JSON.stringify(value),"comp")).toEqual({value});
  const mixed={phone:{...value.phone,figma:"example"}};
  expect(parseProperty(JSON.stringify(mixed),"comp")).toHaveProperty("problem");
});

describe("which region a kept draft is of", () => {
  const region = (name: string, path: string, children: Region[] = []) => ({ name, path, kind: "button", label: "", children }) as unknown as Region;
  it("follows a named region when others move past it", () => {
    const before = [region("pay", "layout[0]"), region("back", "layout[1]")];
    const after = [region("back", "layout[0]"), region("pay", "layout[1]")];
    expect(regionIdentity(after, after[1] as Region)).toBe(regionIdentity(before, before[0] as Region));
    expect(regionIdentity(after, after[0] as Region)).not.toBe(regionIdentity(before, before[0] as Region));
  });
  it("is of no other region once one without a name of its own may have moved", () => {
    const before = [region("", "layout[0]"), region("back", "layout[1]")];
    const after = [region("back", "layout[0]"), region("", "layout[1]")];
    expect(regionIdentity(after, after[1] as Region)).not.toBe(regionIdentity(before, before[0] as Region));
    const twice = [region("row", "layout[0]"), region("card", "layout[1]", [region("row", "layout[1].children[0]")])];
    expect(regionIdentity(twice, twice[0] as Region)).not.toBe(regionIdentity(twice, twice[1]?.children[0] as Region));
  });
  it("tells a form factor's layout from the default one", () => {
    expect(regionIdentity([region("pay", "layouts.tablet[0]")], region("pay", "layouts.tablet[0]"))).not.toBe(regionIdentity([region("pay", "layout[0]")], region("pay", "layout[0]")));
  });
});

describe("a design still to come", () => {
  const screen = { formFactors: ["phone", "tablet"], properties: { comp: "pending" } } as unknown as Screen;
  it("is no path, and does not reach the other form factors when one gets its design", () => {
    expect(compOn(screen, "phone")).toBe("");
    expect(compWith(screen, "phone", "designs/phone.png")).toEqual({ phone: "designs/phone.png" });
  });
});

describe("drafts whose owner is gone", () => {
  it("are counted only while it is there, or the project does not load", () => {
    const model = { screens: [{ id: "a" }] } as unknown as Model;
    app.model.value = model;
    keepDraft("one", 1, (now) => now.screens.some((s) => s.id === "a"));
    expect(countDrafts()).toBe(1);
    app.model.value = { ...model, screens: [] };
    expect(countDrafts()).toBe(0);
    app.model.value = null;
    expect(countDrafts()).toBe(1);
    forgetDrafts();
  });
});

describe("the fields themselves", () => {
  const field = <T extends HTMLElement>(label: string): T => {
    const found = [...document.querySelectorAll("label")].find((each) => each.textContent?.startsWith(label));
    return (found as HTMLLabelElement | undefined)?.control as unknown as T;
  };

  it("keep the status of a platform the screen is not on now", async () => {
    const calls: [string, unknown][] = [];
    const screen = { id: "a", area: "a", platforms: ["ios"], formFactors: ["phone"], status: { ios: "shipped" }, properties: { status: { ios: "shipped", web: "proposed" } } } as unknown as Screen;
    await act(() => render(h(ScreenProperties, { screen, set: (key: string, value: unknown) => { calls.push([key, value]); } }), document.body));
    const status = field<HTMLSelectElement>("Status on ios");
    await act(() => { status.value = "proposed"; status.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(calls).toEqual([["status", { ios: "proposed", web: "proposed" }]]);
    render(null, document.body);
  });

  it("count an unfinished interaction until its region, or what it was typed over, is gone", async () => {
    const region = (name: string, on: unknown[] = []) => ({ name, kind: "button", label: "Pay", path: "layout[0]", children: [], on, items: [], set: {}, style: {}, to: "", requires: "", status: "", platformNote: "", width: "", widget: "", inWidget: "", item: null, empty: null, line: 1 }) as unknown as Region;
    const now = (...layout: Region[]) => ({ screens: [{ id: "a", layout, layouts: {} }], widgets: [], flows: [], triggers: ["tap"], actions: [{ action: "navigate", needs: "to" }] }) as unknown as Model;
    const screen = now(region("pay")).screens[0] as Screen;
    app.model.value = now(region("pay"));
    await act(() => render(h(RegionProperties, { region: region("pay"), screen, model: now(region("pay")), screenIds: ["a"], isContainer: false, set: () => undefined }), document.body));
    const add = [...document.querySelectorAll("button")].find((button) => button.textContent === "Add interaction");
    await act(() => add?.click());
    expect(countDrafts()).toBe(1);
    app.model.value = now(region("cancel"));
    expect(countDrafts()).toBe(0);
    app.model.value = now(region("pay", [{ trigger: "tap", action: "back", line: 4 }]));
    expect(countDrafts()).toBe(0);
    app.model.value = null;
    forgetDrafts();
    render(null, document.body);
  });
});
