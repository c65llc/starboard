// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

// useMove on its own: the canvas's drag state machine and keyboard move mode,
// driven by synthetic pointer, touch and key events, with core's dry runs and
// the history's save faked so each answer comes exactly when a test says.

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditOp, Files, Region, RegionBox, Screen } from "@c65llc/starboard-core";

import { DRAG_PX, LONG_PRESS_MS, TOUCH_SLOP_PX, useMove } from "../../src/components/useMove.ts";
import type { MoveApi, MoveContext, MoveOptions, Note } from "../../src/components/useMove.ts";
import type { Slot } from "../../src/screens/canvas.ts";
import type { EditOutcome, Selection } from "../../src/state.ts";

function region(name: string, path: string, children: Region[] = []): Region {
  return { name, kind: "text", label: "", to: "", requires: "", status: "", platformNote: "", width: "", style: {}, widget: "", inWidget: "", set: {}, children, item: null, empty: null, items: [], path, line: 1 };
}

const box = (path: string, x: number, y: number, w: number, h: number, axis: RegionBox["axis"] = ""): RegionBox => ({ path, x, y, w, h, axis, shown: true });

/**
 * A 100 x 200 layout, drawn 1:1 on a layer at the page's origin, so a
 * pointer's client coordinates are the drawing's own units:
 *   [0] a      a leaf, y 0-40
 *   [1] b      a column, y 40-140, holding c (40-70) and d (70-100)
 *   [2] e      an empty row, y 140-200
 */
const layout = [
  region("a", "layout[0]"),
  region("b", "layout[1]", [region("c", "layout[1].children[0]"), region("d", "layout[1].children[1]")]),
  region("e", "layout[2]"),
];
const screen: Screen = {
  id: "s",
  title: "S",
  area: "",
  purpose: "",
  presentation: "push",
  status: {},
  platforms: [],
  formFactors: ["phone"],
  states: [],
  layout,
  layouts: {},
  edges: [],
  files: {},
  line: 1,
};
const drawing = {
  width: 100,
  height: 200,
  root: box("", 0, 0, 100, 200, "column"),
  boxes: [
    box("layout[0]", 0, 0, 100, 40),
    box("layout[1]", 0, 40, 100, 100, "column"),
    box("layout[1].children[0]", 0, 40, 100, 30),
    box("layout[1].children[1]", 0, 70, 100, 30),
    box("layout[2]", 0, 140, 100, 60, "row"),
  ],
};
const byPath = new Map<string, Region>();
const walk = (list: Region[]) =>
  list.forEach((r) => {
    byPath.set(r.path, r);
    walk(r.children);
  });
walk(layout);

/** A real single-root widget whose three children use the screen fixture's geometry. */
function widgetContext(): Partial<MoveContext> {
  const path = (value: string) => value.replace(/^layout\[(\d+)\]/, "layout[0].children[$1]");
  const copy = (value: Region): Region => ({ ...value, path: path(value.path), kind: value.path === "layout[1]" ? "column" : value.path === "layout[2]" ? "row" : value.kind, children: value.children.map(copy) });
  const root = { ...region("widget", "layout[0]", layout.map(copy)), kind: "column" };
  const widgetLayout = [root];
  const regions = new Map<string, Region>();
  const visit = (value: Region) => { regions.set(value.path, value); value.children.forEach(visit); };
  visit(root);
  return {
    document: { id: "s", title: "Widget", layout: widgetLayout }, target: { widget: "s" }, layout: widgetLayout,
    byPath: regions, movable: new Set([...regions.keys()].filter(value => value !== "layout[0]")),
    drawing: { ...drawing, root: { ...drawing.root, path: "layout" }, boxes: [box("layout[0]", 0, 0, 100, 200, "column"), ...drawing.boxes.map(value => ({ ...value, path: path(value.path) }))] },
  };
}

const REFUSED = "op 0 (moveRegionTo): invalid edit: a region cannot move into itself";

/** A promise settled when the test says. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface Rig {
  api: () => MoveApi;
  options: MoveOptions;
  /** Core's dry runs, in the order asked; each answers once settled (auto: at once, ok). */
  runs: { op: EditOp; answer: ReturnType<typeof deferred<unknown>> }[];
  saves: { ops: EditOp[]; sel: { before: Selection; after: Selection } }[];
  said: (Note | null)[];
  selects: (string | undefined)[];
  focuses: string[];
  moved: string[];
  inserts: { kind: string; widget?: string | undefined; slot: Slot; project: number }[];
  began: number;
  project: { current: number };
  /** update renders again with context changed by change. */
  update(change: Partial<MoveContext>, scope?: string): void;
}

let layer: HTMLElement;
let host: HTMLElement;

beforeEach(() => {
  host = document.createElement("div");
  layer = document.createElement("div");
  layer.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 200, x: 0, y: 0, width: 100, height: 200, toJSON: () => ({}) });
  document.body.append(host, layer);
});
afterEach(() => {
  act(() => render(null, host));
  document.body.replaceChildren();
  vi.useRealTimers();
});

/** settle lets every promise waiting go on, and the renders they ask for happen. */
const settle = () =>
  act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  });

function mount(opts: { answers?: "auto" | "manual"; refuse?: boolean; outcome?: EditOutcome | (() => Promise<EditOutcome>); context?: Partial<MoveContext> } = {}): Rig {
  let api: MoveApi | undefined;
  const rig: Rig = {
    api: () => {
      if (!api) throw new Error("not mounted");
      return api;
    },
    runs: [],
    saves: [],
    said: [],
    selects: [],
    focuses: [],
    moved: [],
    inserts: [],
    began: 0,
    project: { current: 1 },
    options: undefined as unknown as MoveOptions,
    update(change, scope) {
      rig.options = { ...rig.options, context: { ...rig.options.context, ...change }, ...(scope !== undefined ? { scope } : {}) };
      act(() => render(h(Harness, { options: rig.options }), host));
    },
  };
  function Harness({ options }: { options: MoveOptions }) {
    api = useMove(options);
    return null;
  }
  rig.options = {
    context: {
      files: { "screens.yaml": "v1" } as Files,
      document: screen,
      target: { screen: screen.id },
      root: "",
      layout,
      drawing,
      stale: false,
      byPath,
      movable: new Set(byPath.keys()),
      editing: undefined,
      selected: undefined,
      ...opts.context,
    },
    scope: "s\u0000phone",
    layer: { current: layer },
    dryRun: (op) => {
      const answer = deferred<unknown>();
      rig.runs.push({ op, answer });
      if ((opts.answers ?? "auto") === "auto") {
        if (opts.refuse) answer.reject(new Error(REFUSED));
        else answer.resolve({});
      }
      return answer.promise;
    },
    save: (ops, sel) => {
      rig.saves.push({ ops, sel });
      const o = opts.outcome ?? "saved";
      return typeof o === "function" ? o() : Promise.resolve(o);
    },
    project: () => rig.project.current,
    select: (p) => void rig.selects.push(p),
    say: (n) => void rig.said.push(n),
    focus: (p) => void rig.focuses.push(p),
    began: () => void rig.began++,
    moved: (p) => void rig.moved.push(p),
    insert: (place, slot, project) => void rig.inserts.push({ ...place, slot, project }),
  };
  act(() => render(h(Harness, { options: rig.options }), host));
  return rig;
}

const key = (rig: Rig, k: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent("keydown", { key: k, cancelable: true, ...init });
  act(() => rig.api().onMoveKey(e));
  return e;
};

/** press puts a pointer down on a fresh element, which hands it to beginDrag as the canvas's options do. */
function press(rig: Rig, what: { path: string; kind?: string; widget?: string }, at: { x: number; y: number }, init: PointerEventInit = {}): HTMLElement {
  const el = document.createElement("div");
  document.body.append(el);
  el.addEventListener("pointerdown", (e) => rig.api().beginDrag(e as PointerEvent, what), { once: true });
  act(() => {
    el.dispatchEvent(new PointerEvent("pointerdown", { button: 0, isPrimary: true, pointerId: 1, pointerType: "mouse", clientX: at.x, clientY: at.y, ...init }));
  });
  return el;
}
const pointer = (type: string, x: number, y: number, init: PointerEventInit = {}) =>
  act(() => {
    window.dispatchEvent(new PointerEvent(type, { pointerId: 1, isPrimary: true, clientX: x, clientY: y, ...init }));
  });
const said = (rig: Rig) => rig.said.filter((n): n is Note => n !== null).map((n) => n.text);

describe("DRAG_PX", () => {
  it("is one threshold, shared by the canvas's regions and the library", () => {
    expect(DRAG_PX).toBe(4);
  });
});

describe("keyboard move mode", () => {
  it("scopes a widget document's move and history selection to its widget", async () => {
    const rig = mount({ context: widgetContext() });
    act(() => rig.api().enterMove("layout[0].children[2]"));
    expect(rig.api().move?.slots.every(slot => slot.into !== "")).toBe(true);
    key(rig, "ArrowDown");
    await settle();
    expect(rig.runs[0]?.op).toEqual({ op: "moveRegionTo", widget: "s", path: "layout[0].children[2]", to: "layout[0]", index: 0 });
    key(rig, "Enter");
    await settle();
    expect(rig.saves).toEqual([{
      ops: [{ op: "moveRegionTo", widget: "s", path: "layout[0].children[2]", to: "layout[0]", index: 0 }],
      sel: { before: { widget: "s", region: "layout[0].children[2]" }, after: { widget: "s", region: "layout[0].children[0]" } },
    }]);
  });

  it("switching to a same-ID widget discards a pending screen move even when the caller's scope stays unchanged", async () => {
    const rig = mount({ answers: "manual", context: { target: { screen: "s" } } });
    act(() => rig.api().enterMove("layout[2]"));
    key(rig, "ArrowDown");
    key(rig, "Enter");
    expect(rig.runs).toHaveLength(1);
    rig.update({ target: { widget: "s" } });
    rig.runs[0]?.answer.resolve({});
    await settle();
    expect(rig.saves).toEqual([]);
    expect(rig.api().move).toBeNull();
  });

  it("enterMove selects the region, focuses it, and offers only the places outside it", () => {
    const rig = mount();
    act(() => rig.api().enterMove("layout[1]"));
    const m = rig.api().move;
    expect(m?.mode).toBe("key");
    expect(m?.hover).toBe(-1);
    expect(m?.slots.some((s) => s.inside)).toBe(false);
    expect(m?.slots.map((s) => `${s.into}|${s.index}`)).toEqual(["|0", "|2", "layout[2]|0"]);
    expect(rig.selects).toEqual(["layout[1]"]);
    expect(rig.focuses).toEqual(["layout[1]"]);
    expect(rig.began).toBe(1);
    expect(rig.said).toEqual([null]);
    expect(rig.api().moving.current).toBe(m);
  });

  it("does nothing while the drawing is stale, a label is being edited, the region is not movable, or nothing is drawn", () => {
    for (const context of [{ stale: true }, { editing: "layout[0]" }, { movable: new Set<string>() }, { drawing: null }]) {
      const rig = mount({ context });
      act(() => rig.api().enterMove("layout[0]"));
      expect(rig.api().move).toBeNull();
      expect(rig.selects).toEqual([]);
    }
    const rig = mount();
    act(() => rig.api().enterMove(undefined));
    expect(rig.api().move).toBeNull();
  });

  it("arrows choose a place (clamped at both ends) and ask core about it; Enter moves the region with one edit", async () => {
    const rig = mount();
    act(() => rig.api().enterMove("layout[2]"));
    expect(key(rig, "ArrowUp").defaultPrevented).toBe(true);
    expect(rig.api().move?.hover).toBe(0);
    key(rig, "ArrowDown");
    key(rig, "ArrowRight");
    key(rig, "ArrowDown");
    key(rig, "ArrowDown");
    key(rig, "ArrowDown");
    key(rig, "ArrowDown");
    const m = rig.api().move;
    expect(m?.hover).toBe((m?.slots.length ?? 0) - 1);
    key(rig, "ArrowLeft");
    key(rig, "ArrowLeft");
    key(rig, "ArrowLeft");
    key(rig, "ArrowLeft");
    key(rig, "ArrowLeft");
    expect(rig.api().move?.hover).toBe(0);
    await settle();
    const first = rig.api().move?.slots[0];
    expect(rig.api().verdict(first)).toEqual({ state: "ok" });
    // Each place is asked once a move, however often it is chosen.
    expect(rig.runs.filter((r) => r.op.op === "moveRegionTo" && r.op.to === "" && r.op.index === 0)).toHaveLength(1);

    key(rig, "Enter");
    await settle();
    expect(rig.saves).toEqual([
      {
        ops: [{ op: "moveRegionTo", screen: "s", path: "layout[2]", to: "", index: 0 }],
        sel: { before: { screen: "s", region: "layout[2]" }, after: { screen: "s", region: "layout[0]" } },
      },
    ]);
    expect(rig.said.at(-1)).toEqual({ text: "Moved e", at: "layout[0]" });
    expect(rig.selects.at(-1)).toBe("layout[0]");
    expect(rig.moved).toEqual(["layout[0]"]);
    expect(rig.api().move).toBeNull();
  });

  it("Escape leaves it, saying so, and saves nothing; modified keys and Tab are not its", () => {
    const rig = mount({ context: { selected: "layout[0]" } });
    act(() => rig.api().enterMove("layout[0]"));
    expect(key(rig, "ArrowDown", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(rig.api().move?.hover).toBe(-1);
    expect(key(rig, "Tab").defaultPrevented).toBe(false);
    expect(key(rig, "Escape").defaultPrevented).toBe(true);
    expect(rig.api().move).toBeNull();
    expect(rig.said.at(-1)).toEqual({ text: "Not moved", at: "layout[0]" });
    expect(rig.saves).toEqual([]);
  });

  it("Enter with no place chosen does nothing", async () => {
    const rig = mount();
    act(() => rig.api().enterMove("layout[0]"));
    key(rig, "Enter");
    await settle();
    expect(rig.api().move).not.toBeNull();
    expect(rig.runs).toEqual([]);
  });

  it("a place core refuses: its verdict carries core's reason, and Enter there moves nothing", async () => {
    const rig = mount({ refuse: true });
    act(() => rig.api().enterMove("layout[0]"));
    key(rig, "ArrowDown");
    await settle();
    expect(rig.api().verdict(rig.api().move?.slots[0])).toEqual({ state: "refused", message: "a region cannot move into itself" });
    key(rig, "Enter");
    await settle();
    expect(rig.saves).toEqual([]);
    expect(said(rig)).toEqual(["Not moved"]);
    expect(rig.api().move).toBeNull();
  });

  it("a move whose save fails puts the selection back on the region where it was", async () => {
    const rig = mount({ outcome: "failed" });
    act(() => rig.api().enterMove("layout[2]"));
    key(rig, "ArrowDown");
    key(rig, "Enter");
    await settle();
    expect(rig.saves).toHaveLength(1);
    expect(rig.selects).toEqual(["layout[2]", "layout[0]", "layout[2]"]);
    expect(rig.moved).toEqual([]);
  });

  it("Escape while Enter waits on core: the late ok saves nothing and says nothing more", async () => {
    const rig = mount({ answers: "manual" });
    act(() => rig.api().enterMove("layout[2]"));
    key(rig, "ArrowDown");
    key(rig, "Enter");
    key(rig, "Escape");
    expect(said(rig)).toEqual(["Not moved"]);
    rig.runs.forEach((r) => r.answer.resolve({}));
    await settle();
    expect(rig.saves).toEqual([]);
    expect(said(rig)).toEqual(["Not moved"]);
  });

  it("the files changing while Enter waits on core: Not moved, nothing saved", async () => {
    const rig = mount({ answers: "manual" });
    act(() => rig.api().enterMove("layout[2]"));
    key(rig, "ArrowDown");
    key(rig, "Enter");
    rig.update({ files: { "screens.yaml": "v2" } as Files });
    expect(rig.api().move).toBeNull();
    expect(said(rig)).toEqual(["Not moved"]);
    rig.runs.forEach((r) => r.answer.resolve({}));
    await settle();
    expect(rig.saves).toEqual([]);
    expect(said(rig)).toEqual(["Not moved"]);
  });

  it("another screen, form factor or theme (the scope) ends the move as new files do", () => {
    const rig = mount();
    act(() => rig.api().enterMove("layout[0]"));
    rig.update({}, "s\u0000tablet");
    expect(rig.api().move).toBeNull();
    expect(said(rig)).toEqual(["Not moved"]);
  });

  it("another project opened while the drop waits on core: the late ok saves nothing and says nothing", async () => {
    const rig = mount({ answers: "manual" });
    act(() => rig.api().enterMove("layout[2]"));
    key(rig, "ArrowDown");
    key(rig, "Enter");
    rig.project.current = 2;
    rig.runs.forEach((r) => r.answer.resolve({}));
    await settle();
    expect(rig.saves).toEqual([]);
    expect(said(rig)).toEqual([]);
  });

  it("a save still running when another move begins: its outcome restores no selection", async () => {
    const saving = deferred<EditOutcome>();
    const rig = mount({ outcome: () => saving.promise });
    act(() => rig.api().enterMove("layout[2]"));
    key(rig, "ArrowDown");
    key(rig, "Enter");
    await settle();
    expect(rig.saves).toHaveLength(1);
    act(() => rig.api().enterMove("layout[1]"));
    const selects = rig.selects.length;
    saving.resolve("failed");
    await settle();
    expect(rig.selects).toHaveLength(selects);
    expect(rig.moved).toEqual([]);
  });
});

describe("dragging a region", () => {
  it("is a click until the pointer travels past DRAG_PX; then it picks the region up and selects it", () => {
    const rig = mount();
    press(rig, { path: "layout[0]" }, { x: 50, y: 20 });
    pointer("pointermove", 50 + DRAG_PX, 20);
    expect(rig.api().move).toBeNull();
    expect(rig.api().suppressClick.current).toBe(false);
    pointer("pointermove", 50 + DRAG_PX + 1, 20);
    expect(rig.api().move?.mode).toBe("drag");
    expect(rig.api().move?.path).toBe("layout[0]");
    expect(rig.api().suppressClick.current).toBe(true);
    expect(rig.selects).toEqual(["layout[0]"]);
    expect(rig.began).toBe(1);
  });

  it("hovers the place under the pointer and, released there, moves the region with one edit", async () => {
    const rig = mount();
    press(rig, { path: "layout[0]" }, { x: 50, y: 20 });
    pointer("pointermove", 50, 170);
    const m = rig.api().move;
    expect(m?.slots[m.hover]).toMatchObject({ into: "layout[2]", index: 0 });
    await settle();
    expect(rig.api().verdict(m?.slots[m.hover])).toEqual({ state: "ok" });
    pointer("pointerup", 50, 170);
    await settle();
    expect(rig.saves.map((s) => s.ops)).toEqual([[{ op: "moveRegionTo", screen: "s", path: "layout[0]", to: "layout[2]", index: 0 }]]);
    expect(rig.said.at(-1)).toEqual({ text: "Moved a", at: "layout[1].children[0]" });
    expect(rig.moved).toEqual(["layout[1].children[0]"]);
  });

  it("released outside every container, or cancelled by the browser, it is Not moved", async () => {
    const rig = mount();
    press(rig, { path: "layout[0]" }, { x: 50, y: 20 });
    pointer("pointermove", 150, 20);
    expect(rig.api().move?.hover).toBe(-1);
    pointer("pointerup", 150, 20);
    expect(said(rig)).toEqual(["Not moved"]);
    expect(rig.api().move).toBeNull();

    press(rig, { path: "layout[0]" }, { x: 50, y: 20 });
    pointer("pointermove", 50, 170);
    pointer("pointercancel", 50, 170);
    await settle();
    expect(said(rig)).toEqual(["Not moved", "Not moved"]);
    expect(rig.saves).toEqual([]);
  });

  it("Escape cancels it; the release after says and saves nothing", async () => {
    const rig = mount();
    press(rig, { path: "layout[0]" }, { x: 50, y: 20 });
    pointer("pointermove", 50, 170);
    const esc = new KeyboardEvent("keydown", { key: "Escape", cancelable: true, bubbles: true });
    act(() => void window.dispatchEvent(esc));
    expect(esc.defaultPrevented).toBe(true);
    expect(rig.api().move).toBeNull();
    pointer("pointermove", 50, 10);
    pointer("pointerup", 50, 10);
    await settle();
    expect(said(rig)).toEqual(["Not moved"]);
    expect(rig.saves).toEqual([]);
  });

  it("another pointer's events are not this drag's", () => {
    const rig = mount();
    press(rig, { path: "layout[0]" }, { x: 50, y: 20 });
    pointer("pointermove", 50, 170, { pointerId: 2 });
    expect(rig.api().move).toBeNull();
    pointer("pointermove", 50, 170);
    pointer("pointerup", 50, 170, { pointerId: 2 });
    expect(rig.api().move).not.toBeNull();
  });

  it("a press is not armed by another button, a second pointer, a stale drawing, a label edit, or during a move", () => {
    for (const [init, context] of [
      [{ button: 2 }, {}],
      [{ isPrimary: false }, {}],
      [{}, { stale: true }],
      [{}, { editing: "layout[1]" }],
    ] as [PointerEventInit, Partial<MoveContext>][]) {
      const rig = mount({ context });
      press(rig, { path: "layout[0]" }, { x: 50, y: 20 }, init);
      pointer("pointermove", 50, 170);
      expect(rig.api().move).toBeNull();
      act(() => render(null, host));
    }
    const rig = mount();
    act(() => rig.api().enterMove("layout[1]"));
    press(rig, { path: "layout[0]" }, { x: 50, y: 20 });
    pointer("pointermove", 50, 170);
    expect(rig.api().move?.mode).toBe("key");
  });

  it("a drawing gone stale before the press travels far enough starts no drag", () => {
    const rig = mount();
    press(rig, { path: "layout[0]" }, { x: 50, y: 20 });
    rig.update({ stale: true });
    pointer("pointermove", 50, 170);
    expect(rig.api().move).toBeNull();
    expect(rig.selects).toEqual([]);
  });

  it("leaving the canvas mid-drag lets go of the window's events", () => {
    const rig = mount();
    press(rig, { path: "layout[0]" }, { x: 50, y: 20 });
    pointer("pointermove", 50, 170);
    act(() => render(null, host));
    pointer("pointerup", 50, 170);
    expect(rig.runs.filter((r) => r.op.op === "moveRegionTo")).toHaveLength(1);
    expect(rig.saves).toEqual([]);
    expect(said(rig)).toEqual([]);
  });
});

describe("dragging an item from the library", () => {
  it("selects nothing as it starts, offers every place, and dropped where core allows, hands the add over", async () => {
    const rig = mount({ context: { selected: "layout[1]" } });
    press(rig, { path: "", kind: "text" }, { x: 50, y: -30 });
    pointer("pointermove", 50, 170);
    expect(rig.selects).toEqual([]);
    expect(rig.api().suppressClick.current).toBe(false);
    expect(rig.api().move?.kind).toBe("text");
    expect(rig.api().move?.slots).toHaveLength(8);
    pointer("pointerup", 50, 170);
    await settle();
    expect(rig.runs.map((r) => r.op)).toEqual([{ op: "insertRegion", screen: "s", path: "layout[2]", index: 0, value: { region: "text", kind: "text" } }]);
    expect(rig.inserts).toEqual([{ kind: "text", slot: expect.objectContaining({ into: "layout[2]", index: 0, path: "layout[2].children[0]" }), project: 1 }]);
    expect(rig.saves).toEqual([]);
    expect(rig.api().move).toBeNull();
    expect(said(rig)).toEqual([]);
  });

  it("a widget dropped where core allows adds an instance of it, named for the widget", async () => {
    const rig = mount();
    press(rig, { path: "", kind: "section", widget: "price-card" }, { x: 50, y: -30 });
    pointer("pointermove", 50, 170);
    expect(rig.api().move?.widget).toBe("price-card");
    pointer("pointerup", 50, 170);
    await settle();
    expect(rig.runs.map((r) => r.op)).toEqual([
      { op: "insertRegion", screen: "s", path: "layout[2]", index: 0, value: { region: "price-card", widget: "price-card" } },
    ]);
    expect(rig.inserts).toEqual([{ kind: "section", widget: "price-card", slot: expect.objectContaining({ into: "layout[2]", index: 0 }), project: 1 }]);
  });

  it("refused, or released off the canvas, is Not added", async () => {
    const rig = mount({ refuse: true });
    press(rig, { path: "", kind: "text" }, { x: 50, y: -30 });
    pointer("pointermove", 50, 170);
    pointer("pointerup", 50, 170);
    await settle();
    expect(said(rig)).toEqual(["Not added"]);
    press(rig, { path: "", kind: "text" }, { x: 50, y: -30 });
    pointer("pointermove", 150, 170);
    pointer("pointerup", 150, 170);
    expect(said(rig)).toEqual(["Not added", "Not added"]);
    expect(rig.inserts).toEqual([]);
  });

  it("a library press by touch is a drag at once: only a region waits for a long press", () => {
    const rig = mount();
    press(rig, { path: "", kind: "text" }, { x: 50, y: -30 }, { pointerType: "touch" });
    pointer("pointermove", 50, 170, { pointerType: "touch" });
    expect(rig.api().move?.kind).toBe("text");
  });
});

describe("dragging a region by touch", () => {
  beforeEach(() => vi.useFakeTimers());

  const touch = { pointerType: "touch" } as const;

  it("a long press held still picks it up; its moves are then kept from scrolling and the context menu", () => {
    const rig = mount();
    press(rig, { path: "layout[0]" }, { x: 50, y: 20 }, touch);
    pointer("pointermove", 50 + TOUCH_SLOP_PX, 20, touch);
    act(() => void vi.advanceTimersByTime(LONG_PRESS_MS - 1));
    expect(rig.api().move).toBeNull();
    const early = new TouchEvent("touchmove", { cancelable: true });
    window.dispatchEvent(early);
    expect(early.defaultPrevented).toBe(false);
    act(() => void vi.advanceTimersByTime(1));
    expect(rig.api().move?.mode).toBe("drag");
    expect(rig.selects).toEqual(["layout[0]"]);
    const late = new TouchEvent("touchmove", { cancelable: true });
    window.dispatchEvent(late);
    expect(late.defaultPrevented).toBe(true);
    const menu = new Event("contextmenu", { cancelable: true });
    window.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    pointer("pointermove", 50, 170, touch);
    expect(rig.api().move?.slots[rig.api().move?.hover ?? -1]).toMatchObject({ into: "layout[2]" });
  });

  it("a touch that travels past the slop first is a scroll: the long press never comes, and the next press is armed afresh", () => {
    const rig = mount();
    press(rig, { path: "layout[0]" }, { x: 50, y: 20 }, touch);
    pointer("pointermove", 50, 20 + TOUCH_SLOP_PX + 1, touch);
    act(() => void vi.advanceTimersByTime(LONG_PRESS_MS * 2));
    expect(rig.api().move).toBeNull();
    const scroll = new TouchEvent("touchmove", { cancelable: true });
    window.dispatchEvent(scroll);
    expect(scroll.defaultPrevented).toBe(false);
    pointer("pointerup", 50, 60, touch);

    press(rig, { path: "layout[0]" }, { x: 50, y: 20 }, touch);
    act(() => void vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(rig.api().move?.mode).toBe("drag");
  });

  it("lifted before the long press, it is a tap: the timer starts nothing after", () => {
    const rig = mount();
    press(rig, { path: "layout[0]" }, { x: 50, y: 20 }, touch);
    pointer("pointerup", 50, 20, touch);
    act(() => void vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(rig.api().move).toBeNull();
    expect(said(rig)).toEqual([]);
  });
});
