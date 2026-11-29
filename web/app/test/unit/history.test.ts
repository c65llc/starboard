// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import type { EditOp, Files, LintResult, Model } from "@c65llc/starboard-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createMemoryHost } from "../../src/host/memory.ts";
import type { StateCore } from "../../src/state.ts";

// The history module reads the app's one state from store.ts; here that is
// a state over a fake core, as the state tests build one: {op:"set", key,
// value} writes value to the file at key.
vi.mock("../../src/store.ts", async () => {
  const { createState } = await import("../../src/state.ts");
  const core: StateCore = {
    edit(_files: Files, ops: EditOp[]) {
      const changed: Record<string, string> = {};
      for (const op of ops) changed[op.key ?? ""] = String(op.value);
      return Promise.resolve({ files: changed, diagnostics: [] });
    },
    lint: (): Promise<LintResult> => Promise.resolve({ diagnostics: [], errors: 0, warnings: 0, passed: true }),
    model: (): Promise<Model> =>
      Promise.resolve({ screens: [], flows: [], areas: [], idPattern: "", refPattern: "", flowIdPattern: "", flowKeys: [], kinds: [], presentations: [] }),
    fix: () => Promise.resolve({ write: {}, remove: [] }),
  };
  return { app: createState(core) };
});

import { saveStatus } from "../../src/screens/editor.ts";
import { canRedo, canUndo, edit, redo, undo, undoKey } from "../../src/screens/history.ts";
import { app } from "../../src/store.ts";

const A = "a.md";
const setOp = (path: string, value: string): EditOp => ({ op: "set", key: path, value });
const project = (): Files => ({ "starboard.yaml": "version: 1\n", [A]: "one\n" });

beforeEach(async () => {
  await app.open(createMemoryHost(project(), { name: "p" }));
  saveStatus.value = null;
});

describe("undo and redo", () => {
  it("round-trips the file text and the selection", async () => {
    app.selection.value = { screen: "s", region: "0" };
    expect(canUndo.value).toBe(false);
    expect(await edit([setOp(A, "two\n")], { after: { screen: "s", region: "1" } })).toBe("saved");
    expect(canUndo.value).toBe(true);
    expect(canRedo.value).toBe(false);

    expect(await undo()).toBe("saved");
    expect(app.files.value[A]).toBe("one\n");
    expect(app.selection.value).toEqual({ screen: "s", region: "0" });
    expect(saveStatus.value).toBe("Undone");
    expect(canUndo.value).toBe(false);
    expect(canRedo.value).toBe(true);

    expect(await redo()).toBe("saved");
    expect(app.files.value[A]).toBe("two\n");
    expect(app.selection.value).toEqual({ screen: "s", region: "1" });
    expect(saveStatus.value).toBe("Redone");
  });

  it("returns null when there is nothing to undo or redo", async () => {
    expect(await undo()).toBeNull();
    expect(await redo()).toBeNull();
  });

  it("sel.before wins over the selection at the call", async () => {
    app.selection.value = { screen: "s", region: "0" };
    app.selection.value = { screen: "s", region: "9" }; // the caller moved on before editing
    await edit([setOp(A, "two\n")], { before: { screen: "s", region: "0" } });
    expect(app.selection.value).toEqual({ screen: "s", region: "9" });
    await undo();
    expect(app.selection.value).toEqual({ screen: "s", region: "0" });
    await redo();
    expect(app.selection.value).toEqual({ screen: "s", region: "9" });
  });

  it("a new edit after an undo clears redo", async () => {
    await edit([setOp(A, "two\n")]);
    await undo();
    expect(canRedo.value).toBe(true);
    await edit([setOp(A, "three\n")]);
    expect(canRedo.value).toBe(false);
    expect(await redo()).toBeNull();
  });

  it("undoes a file the edit created by deleting it", async () => {
    await edit([setOp("docs/flows/generated/new.md", "n\n")]);
    await undo();
    expect(Object.hasOwn(app.files.value, "docs/flows/generated/new.md")).toBe(false);
    await redo();
    expect(app.files.value["docs/flows/generated/new.md"]).toBe("n\n");
  });

  it("is stale when a file changed since: writes nothing, clears both stacks, says so", async () => {
    await edit([setOp(A, "two\n")]);
    await edit([setOp(A, "three\n")]);
    await undo(); // now two; redo has a step
    await app.applyChanges({ [A]: "typed in source\n" });
    expect(await undo()).toBeNull();
    expect(app.files.value[A]).toBe("typed in source\n");
    expect(saveStatus.value).toBe("Can't undo: the files changed since that edit.");
    expect(canUndo.value).toBe(false);
    expect(canRedo.value).toBe(false);
  });

  it("redo is stale when a file changed since", async () => {
    await edit([setOp(A, "two\n")]);
    await undo();
    await app.applyChanges({ [A]: "typed in source\n" });
    expect(await redo()).toBeNull();
    expect(saveStatus.value).toBe("Can't redo: the files changed since that edit.");
    expect(app.files.value[A]).toBe("typed in source\n");
    expect(canRedo.value).toBe(false);
  });

  it("keeps 100 steps: the 101st drops the first", async () => {
    for (let i = 1; i <= 101; i++) await edit([setOp(A, `v${i}\n`)]);
    let undone = 0;
    while (await undo()) undone++;
    expect(undone).toBe(100);
    expect(app.files.value[A]).toBe("v1\n");
  });

  it("clears both stacks when the project is read again", async () => {
    await edit([setOp(A, "two\n")]);
    await edit([setOp(A, "three\n")]);
    await undo();
    expect(canUndo.value && canRedo.value).toBe(true);
    await app.open(createMemoryHost(project(), { name: "q" }));
    expect(canUndo.value).toBe(false);
    expect(canRedo.value).toBe(false);
  });

  it("records nothing for an edit that was not saved", async () => {
    const pending = edit([setOp(A, "two\n")]);
    await app.open(createMemoryHost(project(), { name: "q" }));
    expect(await pending).toBe("discarded");
    expect(canUndo.value).toBe(false);
  });
});

describe("re-entry and in-flight edits", () => {
  it("two un-awaited undos apply once and leave both stacks right", async () => {
    await edit([setOp(A, "two\n")]);
    await edit([setOp(A, "three\n")]);
    const [first, second] = await Promise.all([undo(), undo()]);
    expect(first).toBe("saved");
    expect(second).toBeNull();
    expect(app.files.value[A]).toBe("two\n");
    await undo();
    expect(app.files.value[A]).toBe("one\n");
    expect(await undo()).toBeNull();
    // Each step is on redo exactly once.
    expect(await redo()).toBe("saved");
    expect(await redo()).toBe("saved");
    expect(await redo()).toBeNull();
    expect(app.files.value[A]).toBe("three\n");
  });

  it("an undo asked for while an edit is pending does nothing", async () => {
    await edit([setOp(A, "two\n")]);
    const pending = edit([setOp("b.md", "b\n")]);
    expect(await undo()).toBeNull();
    await pending;
    expect(app.files.value[A]).toBe("two\n");
    expect(app.files.value["b.md"]).toBe("b\n");
    await undo(); // reverts the pending edit, now recorded
    expect(Object.hasOwn(app.files.value, "b.md")).toBe(false);
    expect(app.files.value[A]).toBe("two\n");
  });

  it("an edit asked for during an undo records after it", async () => {
    await edit([setOp(A, "two\n")]);
    const undoing = undo();
    const editing = edit([setOp(A, "three\n")]);
    await Promise.all([undoing, editing]);
    expect(app.files.value[A]).toBe("three\n");
    expect(canRedo.value).toBe(false);
    await undo();
    expect(app.files.value[A]).toBe("one\n"); // the edit recorded after the undo started from "one"
  });

  it("records no step for an edit that changes nothing", async () => {
    await edit([setOp(A, "one\n")]);
    expect(canUndo.value).toBe(false);
  });

  it("takes selectAfter when the change lands, not later", async () => {
    app.selection.value = { screen: "s", region: "0" };
    const pending = edit([setOp(A, "two\n")]);
    await pending;
    app.selection.value = { screen: "s", region: "later" };
    await undo();
    await redo();
    expect(app.selection.value).toEqual({ screen: "s", region: "0" });
  });
});

describe("kept-for-download hosts and stale cases", () => {
  it("undoes and redoes on a view-only host (outcome pending)", async () => {
    const mem = createMemoryHost(project(), { name: "ro" });
    await app.open({
      kind: "memory",
      name: "ro",
      canWrite: false,
      readAll: () => mem.readAll(),
      stat: (p) => mem.stat(p),
      write: (c) => mem.write(c),
    });
    expect(await edit([setOp(A, "two\n")])).toBe("pending");
    expect(await undo()).toBe("pending");
    expect(app.files.value[A]).toBe("one\n");
    expect(await redo()).toBe("pending");
    expect(app.files.value[A]).toBe("two\n");
  });

  it("is stale when one path matches and another differs", async () => {
    await edit([setOp(A, "two\n"), setOp("b.md", "b\n")]);
    await app.applyChanges({ "b.md": "other\n" });
    expect(await undo()).toBeNull();
    expect(app.files.value[A]).toBe("two\n");
    expect(canUndo.value).toBe(false);
  });

  it("is stale when a path the edit created was removed (absent, not as expected)", async () => {
    const gen = "docs/flows/generated/g.md";
    await edit([setOp(gen, "g\n")]);
    await app.applyChanges({ [gen]: null });
    expect(await undo()).toBeNull();
    expect(saveStatus.value).toBe("Can't undo: the files changed since that edit.");
    // And a path that must be absent for redo but now exists.
    await edit([setOp(gen, "g2\n")]);
    await undo();
    await app.applyChanges({ [gen]: "typed\n" });
    expect(await redo()).toBeNull();
    expect(saveStatus.value).toBe("Can't redo: the files changed since that edit.");
  });
});

describe("undoKey", () => {
  it("ignores key repeat, handled events and dialogs", () => {
    const e = (init: KeyboardEventInit, target?: Element) => {
      const ev = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "z", metaKey: true, ...init });
      if (target) Object.defineProperty(ev, "target", { value: target });
      return ev;
    };
    expect(undoKey(e({ repeat: true }))).toBeNull();
    const handled = e({});
    handled.preventDefault();
    expect(undoKey(handled)).toBeNull();
    const dialog = document.createElement("dialog");
    const inner = document.createElement("button");
    dialog.append(inner);
    expect(undoKey(e({}, inner))).toBeNull();
  });
});

describe("undoKey table", () => {
  const key = (init: KeyboardEventInit, target?: Element) => {
    const e = new KeyboardEvent("keydown", { bubbles: true, ...init });
    if (target) Object.defineProperty(e, "target", { value: target });
    return undoKey(e);
  };
  it("maps the shortcuts", () => {
    expect(key({ key: "z", metaKey: true })).toBe("undo");
    expect(key({ key: "z", ctrlKey: true })).toBe("undo");
    expect(key({ key: "Z", metaKey: true, shiftKey: true })).toBe("redo");
    expect(key({ key: "z", ctrlKey: true, shiftKey: true })).toBe("redo");
    expect(key({ key: "y", ctrlKey: true })).toBe("redo");
    expect(key({ key: "z" })).toBeNull();
    expect(key({ key: "y" })).toBeNull();
  });
  it("leaves text fields, selects and contenteditable their own undo", () => {
    for (const tag of ["input", "textarea", "select"]) {
      expect(key({ key: "z", metaKey: true }, document.createElement(tag))).toBeNull();
    }
    const host = document.createElement("div");
    host.setAttribute("contenteditable", "true");
    const inner = document.createElement("span");
    host.append(inner);
    expect(key({ key: "z", metaKey: true }, inner)).toBeNull();
    expect(key({ key: "z", metaKey: true }, document.createElement("button"))).toBe("undo");
  });
});
