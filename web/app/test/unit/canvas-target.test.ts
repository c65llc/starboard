// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Region, RenderLayout } from "@c65llc/starboard-core";
import { Canvas } from "../../src/components/Canvas.tsx";
import { canvasPort, saveStatus } from "../../src/screens/editor.ts";
import type { LayoutDocument, LayoutTarget } from "../../src/screens/target.ts";

const calls = vi.hoisted(() => ({ screen: vi.fn(), widget: vi.fn(), edit: vi.fn() }));
vi.mock("../../src/core.ts", () => ({ getCore: () => ({ renderLayout: calls.screen, renderWidgetLayout: calls.widget }), dryEdit: vi.fn() }));
vi.mock("../../src/screens/history.ts", async () => {
  const { signal } = await import("@preact/signals");
  return { edit: calls.edit, stepped: signal(0) };
});

const region: Region = { name: "root", kind: "column", label: "Root", to: "", requires: "", status: "", platformNote: "", width: "", style: {}, widget: "", inWidget: "", set: {}, children: [], item: null, empty: null, items: [], path: "layout[0]", line: 1 };
const files = {};
const model = { id: "same", title: "Same", layout: [region] };
const box = { path: "layout[0]", x: 8, y: 8, w: 100, h: 80, axis: "column" as const, shown: true };
const picture = (text: string): RenderLayout => ({ svg: `<svg xmlns="http://www.w3.org/2000/svg"><text>${text}</text></svg>`, width: 116, height: 96, root: { ...box, path: "layout" }, regions: [box], surface: "#ffffff" });
let host: HTMLDivElement;
const show = async (target: LayoutTarget, documentModel: LayoutDocument = model) => {
  await act(async () => { render(h(Canvas, { files, document: documentModel, target, formFactor: "phone", root: "", layout: documentModel.layout, selected: "layout[0]", onSelect: vi.fn() }), host); });
};
const settle = async () => { await act(async () => { await Promise.resolve(); }); };

beforeEach(() => {
  vi.clearAllMocks();
  saveStatus.value = null;
  vi.stubGlobal("matchMedia", () => ({ addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  calls.screen.mockResolvedValue(picture("SCREEN"));
  calls.widget.mockResolvedValue(picture("WIDGET"));
  calls.edit.mockResolvedValue("saved");
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => { act(() => render(null, host)); host.remove(); vi.unstubAllGlobals(); });

describe("canvas document targets", () => {
  it("draws a screen in the state asked for, and redraws when it changes", async () => {
    const draw = async (state?: string) => {
      await act(async () => { render(h(Canvas, { files, document: model, target: { screen: "same" }, formFactor: "phone", state, root: "", layout: model.layout, onSelect: vi.fn() }), host); });
      await settle();
    };
    await draw();
    expect(calls.screen).toHaveBeenLastCalledWith({}, "same", "phone", undefined, undefined);
    expect(host.querySelector("img")?.getAttribute("alt")).toBe("Wireframe of same on phone");
    await draw("busy");
    expect(calls.screen).toHaveBeenLastCalledWith({}, "same", "phone", undefined, "busy");
    expect(host.querySelector("img")?.getAttribute("alt")).toBe("Wireframe of same on phone in busy");
    expect(calls.screen).toHaveBeenCalledTimes(2);
  });

  it("draws a widget without screen metadata and adds inside its single root", async () => {
    await show({ widget: "same" });
    await settle();
    expect(calls.widget).toHaveBeenCalledWith({}, "same", undefined);
    expect(calls.screen).not.toHaveBeenCalled();
    expect(host.querySelector("img")?.getAttribute("alt")).toBe("Wireframe of widget same");
    expect(host.querySelector<HTMLButtonElement>(".canvas__move")?.disabled).toBe(true);
    await act(async () => { expect(canvasPort.value?.add({ kind: "text" })).toBe(true); });
    expect(calls.edit).toHaveBeenCalledWith([
      { op: "insertRegion", widget: "same", path: "layout[0]", index: 0, value: { region: "text", kind: "text" } },
    ], { before: { widget: "same", region: "layout[0]" }, after: { widget: "same", region: "layout[0].children[0]" } });
  });

  it("explains a refused second root in the visible save status and writes nothing", async () => {
    calls.widget.mockResolvedValue({ ...picture("LEAF"), regions: [{ ...box, axis: "" }] });
    await show({ widget: "same" }, { ...model, layout: [{ ...region, kind: "text" }] });
    await settle();
    act(() => { expect(canvasPort.value?.add({ kind: "text" })).toBe(false); });
    expect(calls.edit).not.toHaveBeenCalled();
    expect(saveStatus.value).toMatch(/one root.*container/);
  });

  it("commits an inline widget label to the widget definition", async () => {
    await show({ widget: "same" });
    await settle();
    const option = host.querySelector<HTMLElement>('[role="option"]');
    expect(option).not.toBeNull();
    act(() => { option?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    const input = host.querySelector<HTMLInputElement>(".canvas__label");
    expect(input).not.toBeNull();
    if (!input) throw new Error("no label editor");
    input.value = "Shared widget label";
    act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(calls.edit).toHaveBeenCalledWith([{ op: "set", widget: "same", path: "layout[0]", key: "label", value: "Shared widget label" }]);
  });

  it("makes the old widget drawing inert while a same-ID screen is still loading", async () => {
    await show({ widget: "same" });
    await settle();
    let finish!: (value: RenderLayout) => void;
    calls.screen.mockReturnValue(new Promise<RenderLayout>(resolve => { finish = resolve; }));
    await show({ screen: "same" });
    await settle();
    expect(host.querySelector(".canvas__stage")?.hasAttribute("inert")).toBe(true);
    expect(host.querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(host.querySelector<HTMLButtonElement>(".canvas__move")?.disabled).toBe(true);
    await act(async () => finish(picture("SCREEN")));
    await settle();
    expect(host.querySelector(".canvas__stage")?.hasAttribute("inert")).toBe(false);
    expect(host.querySelector<HTMLButtonElement>(".canvas__move")?.disabled).toBe(false);
  });

  it("ignores a late widget drawing after switching to a same-ID screen", async () => {
    let finish!: (value: RenderLayout) => void;
    calls.widget.mockReturnValue(new Promise<RenderLayout>(resolve => { finish = resolve; }));
    await show({ widget: "same" });
    await show({ screen: "same" });
    await settle();
    await act(async () => finish(picture("LATE WIDGET")));
    await settle();
    const image = host.querySelector("img");
    expect(image?.getAttribute("alt")).toBe("Wireframe of same on phone");
    expect(decodeURIComponent(image?.getAttribute("src") ?? "")).toContain("SCREEN");
    expect(decodeURIComponent(image?.getAttribute("src") ?? "")).not.toContain("LATE WIDGET");
  });
});
