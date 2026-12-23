// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import type { EditOp, Files, LintResult, Model } from "@c65llc/starboard-core";
import type { Signal } from "@preact/signals";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMemoryHost } from "../../src/host/memory.ts";
import type { StateCore } from "../../src/state.ts";

// The history module reads the app's one state from store.ts; here that is
// a state over a fake core, as the state tests build one: {op:"set", key,
// value} writes value to the file at key.
// An op on key "held" waits for held.release() and then fails, as a core that
// refuses an edit after a while.
const held = vi.hoisted(() => {
  let release = (): void => undefined;
  return {
    wait: () =>
      new Promise<void>((r) => {
        release = r;
      }),
    release: () => release(),
  };
});

/** The file an editor holds unsaved text of. */
const drafted = vi.hoisted((): { path: string | null } => ({ path: null }));

vi.mock("../../src/store.ts", async () => {
  const { createState } = await import("../../src/state.ts");
  const core: StateCore = {
    async edit(_files: Files, ops: EditOp[]) {
      const changed: Record<string, string> = {};
      for (const op of ops) {
        // As core's does, it says nothing of pages it can't make.
        if (op.op === "generate") continue;
        if (op.key === "boom") throw new Error("core refused");
        if (op.key === "held") {
          await held.wait();
          throw new Error("core refused");
        }
        changed[op.key ?? ""] = String(op.value);
      }
      return { files: changed, diagnostics: [] };
    },
    lint: (): Promise<LintResult> => Promise.resolve({ diagnostics: [], errors: 0, warnings: 0, passed: true }),
    model: (): Promise<Model> =>
      Promise.resolve({ screens: [], flows: [], areas: [], idPattern: "", refPattern: "", flowIdPattern: "", flowKeys: [], kinds: [], presentations: [], widgets: [], styleRoles: [], kindInfo: [] }),
    linkWidget: async () => ({files: {}, diagnostics: []}),
    fix: () => Promise.resolve({ write: {}, remove: [] }),
    // format upper-cases a.md; generate refuses a bad one, as core does a project with load errors.
    format: (files: Files) => Promise.resolve({ "a.md": (files["a.md"] ?? "").toUpperCase() }),
    generate: async (files: Files) => {
      if (files["a.md"] === "bad\n") throw new Error("a.md does not parse.");
      return {};
    },
  };
  return { app: createState(core), registerPendingDraft: vi.fn(), hasDraftOf: (path: string) => drafted.path === path };
});

vi.mock("../../src/core.ts", () => ({
  dryEdit: async (_files: Files, ops: EditOp[]) => ({
    files: Object.fromEntries(ops.map(op => [op.key ?? "", String(op.value)])),
    diagnostics: [],
  }),
  getCore: () => ({
    scope: async () => ({ content: "docs" }),
    model: async () => app.model.value,
    generate: async () => ({}),
  }),
}));

import { navigate, route } from "../../src/router.ts";
import { chosen, saveStatus, screenShown, tab } from "../../src/screens/editor.ts";
import { canRedo, canUndo, edit, editsRunning, listenProjectUndo, projectCommand, recorded, redo, redoLabel, stepped, undo, undoKey, undoKeysElsewhere, undoLabel } from "../../src/screens/history.ts";
import { discardScreenDraft, saveScreenDraft, screenDraft, stageScreenProperty } from "../../src/screens/studio-draft.ts";
import { DesktopEdits } from "../../src/host/desktop-edit.ts";
import { app } from "../../src/store.ts";

const A = "a.md";
const STALE = "Change A Md: a.md changed since. Nothing was written. Its older version is in git, if it was committed.";
const setOp = (path: string, value: string): EditOp => ({ op: "set", key: path, value });
const project = (): Files => ({ "starboard.yaml": "version: 1\n", [A]: "one\n" });

/** Time passes between one edit and the next, so that two are never taken for one value nudged twice (undo-steps.ts). */
let clock = 1_000_000;

beforeEach(async () => {
  vi.spyOn(Date, "now").mockImplementation(() => (clock += 2000));
  await app.open(createMemoryHost(project(), { name: "p" }));
  saveStatus.value = null;
});

describe("when the desktop screen editor has a property draft", () => {
  afterEach(discardScreenDraft);

  it("undoes the draft's own changes first, one property at a time, then the saved ones", async () => {
    const property = (key: string, value: string) => ({ op: "set", screen: "auth.sign-in", path: "", key, value }) as const;
    await edit([setOp(A, "saved\n")]);
    await stageScreenProperty(property(A, "one draft\n"));
    await stageScreenProperty(property(A, "nudged\n"));
    await stageScreenProperty(property("b.md", "b\n"));
    expect(undoLabel.value).toBe("Change B Md");
    await undo();
    expect(screenDraft.value?.ops).toEqual([property(A, "nudged\n")]);
    expect(app.files.value[A]).toBe("saved\n");
    await undo();
    expect(screenDraft.value).toBeNull();
    expect(await undo()).toBe("saved");
    expect(app.files.value[A]).toBe("one\n");
  });

  it("leaves the draft of a project opened while an undo waited alone", async () => {
    const running = edit([setOp("held", "x")]);
    const undoing = undo();
    await new Promise((r) => setTimeout(r, 0)); // core has the edit
    await app.open(createMemoryHost(project(), { name: "q" }));
    const op = { op: "set", screen: "auth.sign-in", path: "", key: A, value: "in q\n" } as const;
    await stageScreenProperty(op);
    held.release();
    await running;
    expect(await undoing).toBeNull();
    expect(screenDraft.value?.ops).toEqual([op]);
  });

  it("preserves the draft when a redo or a project command would write other source", async () => {
    await edit([setOp(A, "saved before draft\n")]);
    await undo();
    await redo();
    await stageScreenProperty({ op: "set", screen: "auth.sign-in", path: "", key: A, value: "pending property\n" });

    expect(await redo()).toBeNull();
    const change = vi.fn(() => app.applyChanges({ [A]: "project command\n" }));
    expect(await projectCommand(change, "formatted")).toBe("discarded");
    expect(change).not.toHaveBeenCalled();
    expect(app.notice.value).toMatch(/Save or discard/);
    expect(app.files.value[A]).toBe("saved before draft\n");

    await saveScreenDraft();
    expect(app.files.value[A]).toBe("pending property\n");
    expect(await edit([setOp(A, "allowed after save\n")])).toBe("saved");
  });

  it("saves the draft ahead of a layout edit, each its own step to undo", async () => {
    await stageScreenProperty({ op: "set", screen: "auth.sign-in", path: "", key: A, value: "pending property\n" });
    expect(await edit([{ op: "insertRegion", screen: "auth.sign-in", key: A, value: "structural change\n" }])).toBe("saved");
    expect(app.notice.value).toBe("Saved your pending change first. Undo steps back through both.");
    expect(app.files.value[A]).toBe("structural change\n");
    await undo();
    expect(app.files.value[A]).toBe("pending property\n");
    await undo();
    expect(app.files.value[A]).toBe("one\n");
  });

  it("holds the layout edit back, and says why, while the draft cannot be saved", async () => {
    await stageScreenProperty({ op: "set", screen: "auth.sign-in", path: "", key: "title", value: " " });
    expect(await edit([setOp(A, "structural change\n")])).toBe("discarded");
    expect(app.notice.value).toBe("Not changed: your pending changes can't be saved yet. Enter a screen title before saving.");
    expect(app.files.value[A]).toBe("one\n");
  });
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
    // Nothing showed screen s: the undo went there, and says so.
    expect(saveStatus.value).toBe("Undone on s");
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

  it("is stale when a file changed since: writes nothing, says which, and forgets that step alone", async () => {
    await edit([setOp(A, "two\n")]);
    await edit([setOp(A, "three\n")]);
    await undo(); // now two; redo has a step
    await app.applyChanges({ [A]: "typed in source\n" });
    expect(await undo()).toBeNull();
    expect(app.files.value[A]).toBe("typed in source\n");
    expect(saveStatus.value).toBe(`Can't undo ${STALE}`);
    expect(canUndo.value).toBe(false);
    expect(canRedo.value).toBe(true);
  });

  it("a change by another program blocks only the steps of the files it touched", async () => {
    await edit([setOp("b.md", "b\n")]);
    await edit([setOp(A, "two\n")]);
    await app.applyChanges({ [A]: "outside\n" });
    expect(await undo()).toBeNull();
    expect(await undo()).toBe("saved");
    expect(Object.hasOwn(app.files.value, "b.md")).toBe(false);
    expect(app.files.value[A]).toBe("outside\n");
  });

  it("a value nudged twice within a second is one step", async () => {
    vi.spyOn(Date, "now").mockReturnValue(5);
    await edit([setOp(A, "two\n")]);
    await edit([setOp(A, "three\n")]);
    await undo();
    expect(app.files.value[A]).toBe("one\n");
    expect(canUndo.value).toBe(false);
  });

  it("keeps the steps when the same project is read again, and names the next", async () => {
    await edit([{ op: "insertRegion", key: A, value: "two\n" }]);
    await app.reload();
    expect(undoLabel.value).toBe("Insert Region");
    expect(await undo()).toBe("saved");
    expect(app.files.value[A]).toBe("one\n");
    expect(redoLabel.value).toBe("Insert Region");
  });

  it("recorded makes a change made elsewhere a step, and leaves saying so to its caller", async () => {
    expect(await recorded("Edit Flow", (on) => app.applyChanges({ [A]: "two\n" }, on))).toBe("saved");
    expect(saveStatus.value).toBeNull();
    expect(undoLabel.value).toBe("Edit Flow");
    await expect(recorded("Edit Flow", () => Promise.reject(new Error("no such flow")))).rejects.toThrow("no such flow");
    expect(undoLabel.value).toBe("Edit Flow");
  });

  it("redo is stale when a file changed since", async () => {
    await edit([setOp(A, "two\n")]);
    await undo();
    await app.applyChanges({ [A]: "typed in source\n" });
    expect(await redo()).toBeNull();
    expect(saveStatus.value).toMatch(/^Can't redo Change .*: \S+ changed since\. Nothing was written\./);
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

  it("an undo asked for while an edit is pending waits for it, and undoes it", async () => {
    const B = "docs/flows/generated/b.md";
    await edit([setOp(A, "two\n")]);
    const pending = edit([setOp(B, "b\n")]);
    expect(editsRunning()).toBe(true);
    const undoing = undo();
    expect(await pending).toBe("saved");
    expect(await undoing).toBe("saved");
    // The edit that was pending is the one undone, once it was recorded.
    expect(Object.hasOwn(app.files.value, B)).toBe(false);
    expect(app.files.value[A]).toBe("two\n");
    expect(canRedo.value).toBe(true);
    await undo();
    expect(app.files.value[A]).toBe("one\n");
    expect(editsRunning()).toBe(false);
  });

  it("the first edit's undo, asked for while it is still pending, waits for it too", async () => {
    const pending = edit([setOp(A, "two\n")]);
    expect(canUndo.value).toBe(false);
    expect(editsRunning()).toBe(true);
    const undoing = undo();
    await pending;
    expect(await undoing).toBe("saved");
    expect(app.files.value[A]).toBe("one\n");
  });

  it("a redo asked for while an edit is pending waits for it: the edit clears redo, so it does nothing", async () => {
    await edit([setOp(A, "two\n")]);
    await undo();
    const pending = edit([setOp(A, "three\n")]);
    const redoing = redo();
    await pending;
    expect(await redoing).toBeNull();
    expect(app.files.value[A]).toBe("three\n");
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

  it("an undo that waited for an edit that then fails is dropped: it reverts nothing, and says why", async () => {
    await edit([setOp(A, "two\n")]);
    const failing = edit([setOp("held", "x")]);
    expect(editsRunning()).toBe(true);
    const undoing = undo();
    await Promise.resolve();
    held.release();
    expect(await failing).toBe("failed");
    expect(await undoing).toBeNull();
    // The step before the failed edit is not the one the user asked to undo.
    expect(app.files.value[A]).toBe("two\n");
    expect(canUndo.value).toBe(true);
    expect(canRedo.value).toBe(false);
    // Core's reason survives, with what happened to the undo and what to do next.
    expect(saveStatus.value).toBe("Nothing undone. The last change didn't save: core refused. Fix it and try again.");
    // The next undo, with nothing in flight, undoes it.
    expect(await undo()).toBe("saved");
    expect(app.files.value[A]).toBe("one\n");
  });

  it("a redo that waited for an edit that then fails is dropped too", async () => {
    await edit([setOp(A, "two\n")]);
    await undo();
    const failing = edit([setOp("held", "x")]);
    const redoing = redo();
    await Promise.resolve();
    held.release();
    expect(await failing).toBe("failed");
    expect(await redoing).toBeNull();
    expect(app.files.value[A]).toBe("one\n");
    expect(canRedo.value).toBe(true);
    expect(saveStatus.value).toBe("Nothing redone. The last change didn't save: core refused. Fix it and try again.");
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

describe("an undo or redo goes back to its edit's screen and form factor", () => {
  it("shows the step's screen on the form factor it was made on, its selection selected, and keeps the status", async () => {
    navigate({ name: "screens", screen: "s" });
    chosen.value = { screen: "s", formFactor: "tablet" };
    app.selection.value = { screen: "s", region: "0" };
    await edit([setOp(A, "two\n")]);
    navigate({ name: "screens", screen: "t" });
    chosen.value = { screen: "t", formFactor: "phone" };
    app.selection.value = { screen: "t" };
    const n = stepped.value;

    expect(await undo()).toBe("saved");
    expect(route.value).toEqual({ name: "screens", screen: "s" });
    expect(chosen.value).toEqual({ screen: "s", formFactor: "tablet" });
    expect(app.selection.value).toEqual({ screen: "s", region: "0" });
    expect(stepped.value).toBe(n + 1);
    // The view showing s, as the navigation makes it, keeps what was said; another screen clears it.
    screenShown("s");
    expect(saveStatus.value).toBe("Undone on s · tablet");
    screenShown("t");
    expect(saveStatus.value).toBeNull();

    navigate({ name: "screens", screen: "t" });
    chosen.value = { screen: "s", formFactor: "phone" };
    expect(await redo()).toBe("saved");
    expect(route.value).toEqual({ name: "screens", screen: "s" });
    expect(chosen.value).toEqual({ screen: "s", formFactor: "tablet" });
    expect(saveStatus.value).toBe("Redone on s · tablet");
  });

  it("names the form factor when only that changes, and the tab when the Source tab was showing", async () => {
    navigate({ name: "screens", screen: "s" });
    chosen.value = { screen: "s", formFactor: "tablet" };
    await edit([setOp(A, "two\n")]);
    chosen.value = { screen: "s", formFactor: "phone" };
    expect(await undo()).toBe("saved");
    expect(saveStatus.value).toBe("Undone on tablet");
    // Already there: nothing to name.
    expect(await redo()).toBe("saved");
    expect(saveStatus.value).toBe("Redone");
    tab.value = "source";
    expect(await undo()).toBe("saved");
    expect(tab.value).toBe("layout");
    expect(saveStatus.value).toBe("Undone on tablet");
  });
});

describe("the stale check runs in the save queue", () => {
  it("an undo queued behind a slower change is stale once that change lands, and writes nothing", async () => {
    await edit([setOp(A, "two\n")]);
    // A change ahead in the queue (the lint panel's Fix, say) that has not landed when Undo is pressed.
    const slow = app.applyChanges({ [A]: "formatted\n" });
    expect(app.files.value[A]).toBe("two\n"); // queued, not landed
    const undoing = undo();
    expect(await slow).toBe("saved");
    expect(await undoing).toBeNull();
    expect(app.files.value[A]).toBe("formatted\n");
    expect(saveStatus.value).toMatch(/^Can't undo Change .*: \S+ changed since\. Nothing was written\./);
    expect(canUndo.value).toBe(false);
    expect(canRedo.value).toBe(false);
  });
});

describe("a late continuation after another project was opened", () => {
  /** elsewhere reads another project, as Open does. */
  const elsewhere = () => {
    app.reads.value++;
    (app.projectSession as Signal<number>).value++;
  };

  it("an edit waiting out an undo is discarded when another project is read meanwhile: it writes nothing", async () => {
    await edit([setOp(A, "two\n")]);
    const undoing = undo();
    const editing = edit([setOp(A, "three\n")]);
    elsewhere(); // the project was read again while the edit waited
    expect(await editing).toBe("discarded");
    await undoing;
    expect(app.files.value[A]).toBe("one\n"); // only the undo wrote
    expect(canUndo.value).toBe(false);
  });

  it("an edit finishing after another project was read leaves the status line to the new one", async () => {
    saveStatus.value = null;
    const editing = edit([setOp(A, "two\n")]);
    elsewhere();
    saveStatus.value = "about the new project";
    await editing;
    expect(saveStatus.value).toBe("about the new project");
    expect(canUndo.value).toBe(false);
  });

  it("an undo found stale after another project was read says nothing and clears nothing of the new one", async () => {
    await edit([setOp(A, "two\n")]);
    const slow = app.applyChanges({ [A]: "formatted\n" });
    const undoing = undo();
    elsewhere();
    saveStatus.value = "about the new project";
    await slow;
    expect(await undoing).toBeNull();
    expect(saveStatus.value).toBe("about the new project");
  });

  it("clears the Saving… it left when it has nothing to say", async () => {
    const editing = edit([setOp(A, "two\n")]);
    expect(saveStatus.value).toBe("Saving…");
    elsewhere();
    await editing;
    expect(saveStatus.value).toBeNull();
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
    // "Undone" does not hide that the change was kept for download: both are said.
    expect(saveStatus.value).toMatch(/^Undone.*\. Change kept for download$/);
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
    expect(saveStatus.value).toMatch(/^Can't undo Change .*: \S+ changed since\. Nothing was written\./);
    // And a path that must be absent for redo but now exists.
    await edit([setOp(gen, "g2\n")]);
    await undo();
    await app.applyChanges({ [gen]: "typed\n" });
    expect(await redo()).toBeNull();
    expect(saveStatus.value).toMatch(/^Can't redo Change .*: \S+ changed since\. Nothing was written\./);
  });
});

describe("a write that fails during an undo or redo", () => {
  /** A project whose writes fail while failing.on. */
  async function openFailing() {
    const mem = createMemoryHost(project(), { name: "f" });
    const failing = { on: false };
    await app.open({
      kind: "memory",
      name: "f",
      canWrite: true,
      readAll: () => mem.readAll(),
      stat: (p) => mem.stat(p),
      write: (c) => (failing.on ? Promise.reject(new Error("disk full")) : mem.write(c)),
    });
    return failing;
  }

  it("undo: the step moves to redo, the notice stays, and a later save then undo works", async () => {
    const failing = await openFailing();
    await edit([setOp(A, "two\n")]);
    await edit([setOp(A, "three\n")]);
    failing.on = true;
    expect(await undo()).toBe("failed");
    expect(app.files.value[A]).toBe("two\n");
    expect(canRedo.value).toBe(true);
    expect(saveStatus.value).toMatch(/^Not saved/);
    expect(saveStatus.value).not.toBe("Undone");
    failing.on = false;
    expect(await app.retrySave()).toBe("saved");
    expect(await undo()).toBe("saved");
    expect(app.files.value[A]).toBe("one\n");
    expect(canUndo.value).toBe(false);
    expect(canRedo.value).toBe(true);
    expect(await redo()).toBe("saved");
    expect(await redo()).toBe("saved");
    expect(app.files.value[A]).toBe("three\n");
  });

  it("redo: the step moves back to undo, and a later save then redo works", async () => {
    const failing = await openFailing();
    await edit([setOp(A, "two\n")]);
    await edit([setOp(A, "three\n")]);
    await undo();
    await undo();
    failing.on = true;
    expect(await redo()).toBe("failed");
    expect(app.files.value[A]).toBe("two\n");
    expect(canUndo.value).toBe(true);
    expect(saveStatus.value).toMatch(/^Not saved/);
    failing.on = false;
    expect(await app.retrySave()).toBe("saved");
    expect(await redo()).toBe("saved");
    expect(app.files.value[A]).toBe("three\n");
    expect(await undo()).toBe("saved");
    expect(await undo()).toBe("saved");
    expect(app.files.value[A]).toBe("one\n");
  });

  it("a failed edit records its step: Save again, then undo, undoes it with earlier steps intact", async () => {
    const failing = await openFailing();
    await edit([setOp(A, "two\n")]);
    failing.on = true;
    expect(await edit([setOp(A, "three\n")])).toBe("failed");
    expect(app.files.value[A]).toBe("three\n");
    expect(canUndo.value).toBe(true);
    expect(saveStatus.value).toMatch(/^Not saved/);
    failing.on = false;
    expect(await app.retrySave()).toBe("saved");
    expect(await undo()).toBe("saved");
    expect(app.files.value[A]).toBe("two\n");
    expect(await undo()).toBe("saved");
    expect(app.files.value[A]).toBe("one\n");
    expect(canUndo.value).toBe(false);
  });

  it("a failed edit then undo reverts the in-memory change, and the redo clears as for any edit", async () => {
    const failing = await openFailing();
    await edit([setOp(A, "two\n")]);
    await undo();
    expect(canRedo.value).toBe(true);
    failing.on = true;
    expect(await edit([setOp(A, "three\n")])).toBe("failed");
    expect(canRedo.value).toBe(false);
    failing.on = false;
    expect(await undo()).toBe("saved"); // writes the kept text's undo, with the earlier unsaved ones
    expect(app.files.value[A]).toBe("one\n");
    expect(canUndo.value).toBe(false);
    expect(canRedo.value).toBe(true);
    expect(await redo()).toBe("saved");
    expect(app.files.value[A]).toBe("three\n");
  });

  it("a failure that left memory untouched records no step", async () => {
    await openFailing();
    expect(await edit([setOp("boom", "x")])).toBe("failed");
    expect(app.files.value[A]).toBe("one\n");
    expect(canUndo.value).toBe(false);
  });

  it("a second edit while the first's save is still unsaved records its own step; both undo in order", async () => {
    const failing = await openFailing();
    failing.on = true;
    expect(await edit([setOp(A, "two\n")])).toBe("failed");
    expect(await edit([setOp(A, "three\n")])).toBe("failed");
    failing.on = false;
    expect(await edit([setOp("starboard.yaml", "version: 2\n")])).toBe("saved"); // writes the unsaved ones too
    expect(await undo()).toBe("saved");
    expect(app.files.value["starboard.yaml"]).toBe("version: 1\n");
    expect(await undo()).toBe("saved");
    expect(app.files.value[A]).toBe("two\n");
    expect(await undo()).toBe("saved");
    expect(app.files.value[A]).toBe("one\n");
    expect(canUndo.value).toBe(false);
  });

  it("Save again that finds the files changed on disk reloads, and the steps of that file can no longer be taken", async () => {
    const mem = createMemoryHost(project(), { name: "f" });
    let fail = false;
    await app.open({
      kind: "memory",
      name: "f",
      canWrite: true,
      readAll: () => mem.readAll(),
      stat: (p) => mem.stat(p),
      write: (c) => (fail ? Promise.reject(new Error("disk full")) : mem.write(c)),
    });
    await edit([setOp(A, "two\n")]);
    fail = true;
    await edit([setOp(A, "three\n")]);
    expect(canUndo.value).toBe(true);
    fail = false;
    await mem.write({ [A]: "outside\n" });
    expect(await app.retrySave()).toBe("reloaded");
    expect(app.files.value[A]).toBe("outside\n");
    expect(await undo()).toBeNull();
    expect(await undo()).toBeNull();
    expect(app.files.value[A]).toBe("outside\n");
    expect(canUndo.value).toBe(false);
  });

  it("a stale refusal forgets the step it could not take, and moves none to redo", async () => {
    const failing = await openFailing();
    await edit([setOp(A, "two\n")]);
    failing.on = true;
    await app.applyChanges({ [A]: "typed\n" }); // fails, but memory holds it
    failing.on = false;
    expect(await undo()).toBeNull();
    expect(app.files.value[A]).toBe("typed\n");
    expect(canRedo.value).toBe(false);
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

describe("a host still writing, and stale checks with created files (#38)", () => {
  /** A host whose writes wait, while hold is on, until release(); written() resolves once one is waiting. */
  async function slowHost() {
    const mem = createMemoryHost(project(), { name: "slow" });
    const gate = { hold: false, release: (): void => undefined, waiting: Promise.resolve() };
    let arrived = (): void => undefined;
    const arm = () => {
      gate.hold = true;
      gate.waiting = new Promise<void>((r) => {
        arrived = r;
      });
    };
    await app.open({
      kind: "memory",
      name: "slow",
      canWrite: true,
      readAll: () => mem.readAll(),
      stat: (p) => mem.stat(p),
      write: async (c) => {
        if (gate.hold) {
          gate.hold = false;
          await new Promise<void>((r) => {
            gate.release = r;
            arrived();
          });
        }
        return mem.write(c);
      },
    });
    return { mem, gate, arm };
  }

  it("an undo asked for while the host is still writing the edit waits for the write, then undoes it", async () => {
    const { mem, gate, arm } = await slowHost();
    await edit([setOp(A, "two\n")]);
    arm();
    const editing = edit([setOp(A, "three\n")]);
    await gate.waiting;
    expect(editsRunning()).toBe(true);
    const undoing = undo();
    // Nothing is undone while the host has not finished: the step is not recorded yet.
    await Promise.resolve();
    expect(app.files.value[A]).toBe("three\n");
    gate.release();
    expect(await editing).toBe("saved");
    expect(await undoing).toBe("saved");
    expect(app.files.value[A]).toBe("two\n");
    expect((await mem.readAll())[A]).toBe("two\n");
    expect(canUndo.value).toBe(true);
    expect(canRedo.value).toBe(true);
  });

  it("a second undo while the first's write is still with the host does nothing; the first lands", async () => {
    const { mem, gate, arm } = await slowHost();
    await edit([setOp(A, "two\n")]);
    await edit([setOp(A, "three\n")]);
    arm();
    const first = undo();
    await gate.waiting;
    expect(await undo()).toBeNull();
    gate.release();
    expect(await first).toBe("saved");
    expect((await mem.readAll())[A]).toBe("two\n");
    expect(await undo()).toBe("saved");
    expect(app.files.value[A]).toBe("one\n");
  });

  it("mixed, with a created file: one path still as the edit left it, another changed since; the created file is not deleted", async () => {
    const B = "docs/flows/generated/b.md";
    await edit([setOp(A, "two\n"), setOp(B, "b\n")]);
    await app.applyChanges({ [A]: "other\n" });
    expect(await undo()).toBeNull();
    expect(app.files.value[A]).toBe("other\n");
    expect(app.files.value[B]).toBe("b\n");
    expect(saveStatus.value).toMatch(/^Can't undo Change .*: \S+ changed since\. Nothing was written\./);
    expect(canUndo.value).toBe(false);
  });

  it("redo is stale when one path matches and another differs, a deleted file among them", async () => {
    const B = "docs/flows/generated/b.md";
    await edit([setOp(A, "two\n"), setOp(B, "b\n")]);
    expect(await undo()).toBe("saved");
    expect(Object.hasOwn(app.files.value, B)).toBe(false);
    // B must be absent for the redo, and is; A must be "one\n", and is not.
    await app.applyChanges({ [A]: "typed\n" });
    expect(await redo()).toBeNull();
    expect(app.files.value[A]).toBe("typed\n");
    expect(Object.hasOwn(app.files.value, B)).toBe(false);
    expect(saveStatus.value).toMatch(/^Can't redo Change .*: \S+ changed since\. Nothing was written\./);
    expect(canRedo.value).toBe(false);
  });
});

describe("the Project menu's commands", () => {
  it("keeps the save's recovery notice when a command changes nothing but its retried save fails", async () => {
    const mem = createMemoryHost(project(), { name: "p" });
    await app.open({ kind: "memory", name: "p", canWrite: true, readAll: () => mem.readAll(), stat: (p) => mem.stat(p), write: () => Promise.reject(new Error("disk full")) });
    expect(await projectCommand((c) => app.applyFormat(c), "formatted")).toBe("failed");
    expect(app.notice.value).toMatch(/^Not saved: disk full/);
    expect(await projectCommand((c) => app.applyFormat(c), "formatted")).toBe("failed");
    expect(app.notice.value).toMatch(/^Not saved: disk full/);
  });

  it("discards a late successful command after another project was read", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const command = projectCommand(async () => { await gate; return "saved"; }, "formatted");
    app.reads.value++;
    app.notice.value = "The new project's notice";
    release();
    expect(await command).toBe("discarded");
    expect(app.notice.value).toBe("The new project's notice");
    expect(canUndo.value).toBe(false);
  });
  it("records a command's change as a step, says in the notice how many files it changed, and undoes", async () => {
    expect(await projectCommand((c) => app.applyFormat(c), "formatted")).toBe("saved");
    expect(app.files.value["a.md"]).toBe("ONE\n");
    expect(app.notice.value).toBe("Formatted 1 file.");
    expect(canUndo.value).toBe(true);
    expect(await undo()).toBe("saved");
    expect(app.files.value["a.md"]).toBe("one\n");
  });

  it("says when there was nothing to change, and records no step", async () => {
    await projectCommand((c) => app.applyFormat(c), "formatted");
    await projectCommand((c) => app.applyFormat(c), "formatted");
    expect(app.notice.value).toBe("Nothing to change: already formatted.");
    await undo();
    expect(canUndo.value).toBe(false);
  });

  it("undoes from another view with Mod+Z, but leaves Screens and text fields their own", async () => {
    navigate({ name: "gallery" });
    await projectCommand((c) => app.applyFormat(c), "formatted");
    const press = (target: EventTarget) => {
      const e = new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true });
      Object.defineProperty(e, "target", { value: target });
      undoKeysElsewhere(e);
      return e.defaultPrevented;
    };
    expect(press(document.createElement("input"))).toBe(false);
    navigate({ name: "screens" });
    expect(press(document.body)).toBe(false);
    navigate({ name: "gallery" });
    expect(press(document.body)).toBe(true);
    await vi.waitFor(() => expect(app.files.value["a.md"]).toBe("one\n"));
    await vi.waitFor(() => expect(app.notice.value).toMatch(/^Undone/));
  });

  it("takes back or makes again no edit of a file an editor holds unsaved text of, and keeps the step", async () => {
    await edit([setOp(A, "two\n")]);
    drafted.path = A;
    expect(await undo()).toBeNull();
    expect(app.files.value[A]).toBe("two\n");
    expect(saveStatus.value).toBe("Not undone: what you typed in a.md is not saved yet. Save it or take it back in Flows, then undo.");
    drafted.path = "b.md";
    expect(await undo()).toBe("saved");
    drafted.path = A;
    expect(await redo()).toBeNull();
    expect(saveStatus.value).toMatch(/^Not redone: .* then redo\.$/);
    drafted.path = null;
    expect(await redo()).toBe("saved");
    expect(app.files.value[A]).toBe("two\n");
  });

  it("says when an undo could not make the pages again, on Screens and from another view", async () => {
    const unmade = "Undone. The generated pages were left as they were: a.md does not parse. Fix that, then choose Generate Pages.";
    const change = (page: string) => edit([setOp(A, "two\n"), setOp("docs/flows/generated/b.md", page)]);
    await app.open(createMemoryHost({ ...project(), [A]: "bad\n" }, { name: "p" }));
    await change("b\n");
    expect(await undo()).toBe("saved");
    // The page stays as it was, whatever the step remembers of it.
    expect(app.files.value).toMatchObject({ [A]: "bad\n", "docs/flows/generated/b.md": "b\n" });
    expect(app.notice.value).toBe(unmade);
    await change("c\n");
    app.notice.value = null;
    navigate({ name: "gallery" });
    const e = new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true });
    Object.defineProperty(e, "target", { value: document.body });
    undoKeysElsewhere(e);
    await vi.waitFor(() => expect(app.files.value[A]).toBe("bad\n"));
    await new Promise((r) => setTimeout(r, 0));
    expect(app.notice.value).toBe(unmade);
    // The next step made its pages, and says no more of it.
    app.notice.value = null;
    await edit([setOp("c.md", "c\n")]);
    await undo();
    expect(app.notice.value).toBeNull();
  });

  it("keeps a failed save's own notice when an undo from another view cannot write", async () => {
    const mem = createMemoryHost(project(), { name: "p" });
    let failing = false;
    await app.open({ ...mem, kind: mem.kind, name: mem.name, canWrite: true, readAll: () => mem.readAll(), stat: (p) => mem.stat(p), write: (c) => (failing ? Promise.reject(new Error("disk full")) : mem.write(c)) });
    navigate({ name: "gallery" });
    await projectCommand((c) => app.applyFormat(c), "formatted");
    failing = true;
    const e = new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true });
    Object.defineProperty(e, "target", { value: document.body });
    undoKeysElsewhere(e);
    await vi.waitFor(() => expect(app.notice.value).toMatch(/^Not saved: disk full/));
    await new Promise((r) => setTimeout(r, 0));
    expect(app.notice.value).toMatch(/^Not saved: disk full/);
  });

  it("puts core's refusal in the notice, which every view shows", async () => {
    await app.open(createMemoryHost({ ...project(), [A]: "bad\n" }, { name: "p" }));
    expect(await projectCommand((c) => app.applyGenerate(c), "generated")).toBe("failed");
    expect(app.notice.value).toBe("Not generated: a.md does not parse.");
    expect(canUndo.value).toBe(false);
  });
});

describe("project undo keys outside Screens", () => {
  let stop: () => void = () => undefined;
  beforeEach(() => { app.selection.value = {}; chosen.value = null; });
  afterEach(() => { stop(); document.body.replaceChildren(); });

  it.each([
    { failure: "write", isRedo: false }, { failure: "write", isRedo: true },
    { failure: "stat", isRedo: false }, { failure: "stat", isRedo: true },
  ])("preserves the $failure recovery notice after undo/redo (redo=$isRedo)", async ({ failure, isRedo }) => {
    const memory = createMemoryHost(project(), { name: "failure" });
    let hasFailure = false;
    let hasWritten = false;
    await app.open({
      kind: "memory", name: "failure", canWrite: true,
      readAll: () => memory.readAll(),
      stat: async (path) => {
        if (hasFailure && hasWritten && failure === "stat") throw new Error("confirmation unavailable");
        return memory.stat(path);
      },
      write: async (changes) => {
        if (hasFailure && failure === "write") throw new Error("disk full");
        await memory.write(changes);
        hasWritten = true;
      },
    });
    navigate({ name: "gallery" });
    await projectCommand((change) => app.applyFormat(change), "formatted");
    if (isRedo) await undo();
    hasWritten = false;
    hasFailure = true;
    stop = listenProjectUndo(document);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, shiftKey: isRedo, bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(isRedo ? canUndo.value : canRedo.value).toBe(true));
    await Promise.resolve();
    expect(app.notice.value).toContain(failure === "write" ? "disk full" : "confirmation unavailable");
    expect(app.notice.value).toMatch(failure === "write" ? /^Not saved/ : /^Saved, not confirmed/);
  });

  it.each(["gallery", "flows", "map"] as const)("undoes and redoes project commands from %s", async (name) => {
    navigate({ name });
    await projectCommand((change) => app.applyFormat(change), "formatted");
    stop = listenProjectUndo(document);
    const press = (shiftKey = false) => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, shiftKey, bubbles: true, cancelable: true }));
    expect(press()).toBe(false);
    await vi.waitFor(() => expect(app.notice.value).toBe("Undone"));
    expect(app.files.value[A]).toBe("one\n");
    expect(press(true)).toBe(false);
    await vi.waitFor(() => expect(app.notice.value).toBe("Redone"));
    expect(app.files.value[A]).toBe("ONE\n");
  });

  it("native Edit menu commands reach the same history from Gallery", async () => {
    navigate({ name: "gallery" });
    await projectCommand((change) => app.applyFormat(change), "formatted");
    stop = listenProjectUndo(document);
    new DesktopEdits({ mac: true, now: () => 0, execCommand: () => { throw new Error("not a text field"); } }).menu("undo", document);
    await vi.waitFor(() => expect(app.files.value[A]).toBe("one\n"));
    expect(canRedo.value).toBe(true);
  });

  it("leaves text fields and already-handled keys alone and removes its listener", async () => {
    navigate({ name: "flows" });
    await projectCommand((change) => app.applyFormat(change), "formatted");
    stop = listenProjectUndo(document);
    const input = document.createElement("textarea");
    document.body.append(input);
    const key = () => new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true });
    expect(input.dispatchEvent(key())).toBe(true);
    const host = document.createElement("div");
    document.body.append(host);
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    host.attachShadow({ mode: "open" }).append(editor);
    expect(editor.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true, composed: true }))).toBe(true);
    const handled = key();
    handled.preventDefault();
    document.body.dispatchEvent(handled);
    expect(app.files.value[A]).toBe("ONE\n");
    stop();
    expect(document.body.dispatchEvent(key())).toBe(true);
    expect(app.files.value[A]).toBe("ONE\n");
  });
});


describe("widget document history", () => {
  it("undoes a widget edit from a same-ID screen into its own route and selection", async () => {
    route.value = { name: "widgets", widget: "shared" };
    app.selection.value = { widget: "shared", region: "layout[0]" };
    await edit([{ ...setOp(A, "widget edit\n"), widget: "shared" }], { after: { widget: "shared", region: "layout[0].children[0]" } });
    navigate({ name: "screens", screen: "shared" });
    app.selection.value = { screen: "shared" };
    expect(await undo()).toBe("saved");
    expect(route.value).toEqual({ name: "widgets", widget: "shared" });
    expect(app.selection.value).toEqual({ widget: "shared", region: "layout[0]" });
    expect(saveStatus.value).toBe("Undone on widget shared");
    // A screen mount cannot keep a status intended for a same-ID widget.
    screenShown("shared");
    expect(saveStatus.value).toBeNull();
    expect(await redo()).toBe("saved");
    expect(route.value).toEqual({ name: "widgets", widget: "shared" });
    expect(app.selection.value).toEqual({ widget: "shared", region: "layout[0].children[0]" });
  });

  it("uses an explicit screen edit target even when browser Back left a widget selection", async () => {
    navigate({ name: "screens", screen: "shared" });
    app.selection.value = { widget: "shared", region: "layout[0]" };
    await edit([{ ...setOp(A, "screen metadata\n"), screen: "shared" }]);
    route.value = { name: "widgets", widget: "other" };
    expect(await undo()).toBe("saved");
    expect(route.value).toEqual({ name: "screens", screen: "shared" });
    expect(app.selection.value).toEqual({ screen: "shared" });
  });

  it("undoes a screen edit from the same-ID widget back into screen editing", async () => {
    navigate({ name: "screens", screen: "shared" });
    app.selection.value = { screen: "shared", region: "layout[0]" };
    await edit([{ ...setOp(A, "screen edit\n"), screen: "shared" }]);
    route.value = { name: "widgets", widget: "shared" };
    app.selection.value = { widget: "shared" };
    expect(await undo()).toBe("saved");
    expect(route.value).toEqual({ name: "screens", screen: "shared" });
    expect(app.selection.value).toEqual({ screen: "shared", region: "layout[0]" });
  });
});


describe("empty-registry widget creation history", () => {
  it("restores the originating Screens route independently of an empty selection", async () => {
    navigate({ name: "screens" });
    app.selection.value = {};
    await edit([{ ...setOp(A, "first widget\n"), op: "addWidget", widget: "first" }], {
      before: {}, after: { widget: "first" }, beforeRoute: { name: "screens" },
    });
    navigate({ name: "widgets", widget: "first" });
    await undo();
    expect(route.value).toEqual({ name: "screens" });
    expect(app.selection.value).toEqual({});
    await redo();
    expect(route.value).toEqual({ name: "widgets", widget: "first" });
  });
});


describe("screenless definition removal history", () => {
  it("restores the empty Screens route on redo after restoring the last widget on undo", async () => {
    navigate({ name: "widgets", widget: "last" });
    app.selection.value = { widget: "last" };
    await edit([{ ...setOp(A, "removed\n"), op: "removeWidget", widget: "last" }], {
      before: { widget: "last" }, after: {}, beforeRoute: { name: "widgets", widget: "last" }, afterRoute: { name: "screens" },
    });
    navigate({ name: "screens" });
    await undo();
    expect(route.value).toEqual({ name: "widgets", widget: "last" });
    await redo();
    expect(route.value).toEqual({ name: "screens" });
    expect(app.selection.value).toEqual({});
  });
});
