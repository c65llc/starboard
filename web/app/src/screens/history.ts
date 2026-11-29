// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Undo and redo for the screen view's edits. Every edit goes through edit()
// here, which runs it through core (app.applyEdit) and records the files it
// changed, as core wrote them, with the selection before and after. Undo and
// redo write back only those recorded texts (app.applyChanges), and only
// when the files still hold what the step expects: if anything else changed
// them since (the Source tab, an agent, a reload), the history is cleared
// and nothing is written, because a stale text would overwrite newer work.

import { computed, effect, signal } from "@preact/signals";
import type { EditOp } from "@c65llc/starboard-core";

import type { EditOutcome, FileChange, Selection } from "../state.ts";
import { app } from "../store.ts";
import { run, saveStatus } from "./editor.ts";

interface Step {
  change: FileChange;
  selectBefore: Selection;
  selectAfter: Selection;
}

/** The most steps kept; the oldest is dropped past it. */
export const MAX_STEPS = 100;

const undos = signal<readonly Step[]>([]);
const redos = signal<readonly Step[]>([]);

export const canUndo = computed(() => undos.value.length > 0);
export const canRedo = computed(() => redos.value.length > 0);

function clear(): void {
  undos.value = [];
  redos.value = [];
}

// A fresh read of the project (an open or a reload) leaves every recorded
// text describing files that are gone.
let seenReads = app.reads.value;
effect(() => {
  const reads = app.reads.value;
  if (reads === seenReads) return;
  seenReads = reads;
  clear();
});

// Edits, undos and redos must not overlap: two undos from one key held down
// would both see the same top step, and an undo behind an unrecorded edit
// would revert the wrong one. An undo or redo asked for while an edit, undo
// or redo is in flight does nothing (null); an edit asked for during an undo
// or redo waits for it, so it records after it.
let pendingEdits = 0;
let stepping: Promise<unknown> | null = null;

/**
 * edit runs ops through core, reports the outcome in the status line, and,
 * once they are saved (or kept for download), records a step. A caller that
 * changes the selection before calling edit passes the one it started from
 * as sel.before, or undo restores the wrong one.
 */
export async function edit(
  ops: EditOp[],
  sel?: { before?: Selection; after?: Selection },
): Promise<EditOutcome> {
  pendingEdits++;
  try {
    while (stepping) await stepping.catch(() => undefined);
    const selectBefore = sel?.before ?? app.selection.value;
    const reads = app.reads.value;
    let recorded: Step | undefined;
    const outcome = await run(
      app.applyEdit(ops, (change) => {
        const differs = Object.keys(change.after).some((p) => change.after[p] !== change.before[p]);
        if (differs) recorded = { change, selectBefore, selectAfter: sel?.after ?? app.selection.value };
      }),
    );
    if (recorded && reads === app.reads.value) {
      undos.value = [...undos.value, recorded].slice(-MAX_STEPS);
      redos.value = [];
    }
    return outcome;
  } finally {
    pendingEdits--;
  }
}

/** holds reports whether every path of expected has that text in the files now (null: absent). */
function holds(expected: Record<string, string | null>): boolean {
  const files = app.files.value;
  return Object.entries(expected).every(([path, text]) => (Object.hasOwn(files, path) ? files[path] : null) === text);
}

async function apply(dir: "undo" | "redo", top: Step): Promise<EditOutcome> {
  const from = dir === "undo" ? undos : redos;
  const other = dir === "undo" ? redos : undos;
  const { before, after } = top.change;
  const reads = app.reads.value;
  const outcome = await run(app.applyChanges(dir === "undo" ? before : after));
  if (reads !== app.reads.value) return outcome; // reloaded meanwhile: the history is already cleared
  if (outcome === "saved" || outcome === "pending") {
    from.value = from.value.filter((s) => s !== top);
    other.value = [...other.value, top];
    app.selection.value = dir === "undo" ? top.selectBefore : top.selectAfter;
    saveStatus.value = dir === "undo" ? "Undone" : "Redone";
  }
  return outcome;
}

function step(dir: "undo" | "redo"): Promise<EditOutcome | null> {
  if (stepping || pendingEdits > 0) return Promise.resolve(null);
  const top = (dir === "undo" ? undos : redos).value.at(-1);
  if (!top) return Promise.resolve(null);
  if (!holds(dir === "undo" ? top.change.after : top.change.before)) {
    clear();
    saveStatus.value = `Can't ${dir}: the files changed since that edit.`;
    return Promise.resolve(null);
  }
  const running = apply(dir, top);
  stepping = running;
  const done = () => {
    if (stepping === running) stepping = null;
  };
  running.then(done, done);
  return running;
}

/** undo reverts the last recorded edit; null when there is none, or the files changed since. */
export function undo(): Promise<EditOutcome | null> {
  return step("undo");
}

/** redo applies the edit last undone; null when there is none, or the files changed since. */
export function redo(): Promise<EditOutcome | null> {
  return step("redo");
}

/**
 * undoKey says what a key press asks for: Mod+Z undo, Mod+Shift+Z or Ctrl+Y
 * redo. Text fields, selects and contenteditable keep their own undo, and a
 * key held down or a press something handled already asks for nothing; a
 * dialog (the New screen form) is not the view's to undo in.
 */
export function undoKey(e: KeyboardEvent): "undo" | "redo" | null {
  if (e.repeat || e.defaultPrevented) return null;
  const t = e.target;
  if (t instanceof Element && t.closest("input, textarea, select, [contenteditable], dialog")) return null;
  const mod = e.metaKey || e.ctrlKey;
  if (!mod || e.altKey) return null;
  const key = e.key.toLowerCase();
  if (key === "z") return e.shiftKey ? "redo" : "undo";
  if (key === "y" && e.ctrlKey && !e.shiftKey) return "redo";
  return null;
}
