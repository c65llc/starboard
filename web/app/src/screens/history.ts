// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Undo and redo for the screen view's edits. Every edit goes through edit()
// here, which runs it through core (app.applyEdit) and records the files it
// changed, as core wrote them, with the selection before and after and the
// screen and form factor it was made on. Undo and redo write back only those
// recorded texts (app.applyChanges), and only when the files still hold what
// the step expects once its turn in the save queue comes: if anything else
// changed them since (the Source tab, the lint panel's Fix, an agent, a
// reload), the history is cleared and nothing is written, because a stale
// text would overwrite newer work. An undo or redo goes back to the screen
// and form factor of its edit, so what it changes is in view.

import { computed, effect, signal } from "@preact/signals";
import type { EditOp } from "@c65llc/starboard-core";

import { navigate, route } from "../router.ts";
import type { Route } from "../router.ts";
import { FilesChanged } from "../state.ts";
import type { EditOutcome, FileChange, Selection } from "../state.ts";
import { app } from "../store.ts";
import { saveScreenDraft, screenDraft } from "./studio-draft.ts";
import { sameTarget, targetSelection } from "./target.ts";
import { chosen, formFactorOf, run, saveStatus, sayOn, sayOnTarget, tab, words } from "./editor.ts";

interface Step {
  change: FileChange;
  selectBefore: Selection;
  selectAfter: Selection;
  /** The originating route when an empty selection cannot identify a document. */
  beforeRoute?: Route;
  /** The destination route when a lifecycle change leaves no selected document. */
  afterRoute?: Route;
  /** The screen and form factor showing when the edit was made. */
  view: { screen?: string; widget?: string; formFactor?: string };
}

/** The most steps kept; the oldest is dropped past it. */
export const MAX_STEPS = 100;

const undos = signal<readonly Step[]>([]);
const redos = signal<readonly Step[]>([]);

export const canUndo = computed(() => undos.value.length > 0);
export const canRedo = computed(() => redos.value.length > 0);

/** Whether the last edit deleted a flow, so an Undo now brings the flow back. */
export const lastDeletedFlow = computed(() => undos.value.at(-1)?.afterRoute?.name === "flows");

/** How many undos and redos have been applied: a view clears what it said about the edit before. */
export const stepped = signal(0);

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
// would revert the wrong one. An undo or redo asked for while another is in
// flight does nothing (null); one asked for while edits are running waits
// for them, so it steps over what they record; an edit asked for during an
// undo or redo waits for it, so it records after it. An undo or redo that
// waited for an edit that then failed, recording nothing, is dropped: it was
// asked for after that edit, and the step it would take is an older one.
// Each running edit's flag says whether it failed so, and why (what run put
// in the status line): the dropped step says that reason, not only that it
// was dropped, as nothing else on screen keeps it.
const running = new Map<Promise<unknown>, { failed: boolean; reason?: string }>();

/** dropped is what an undo or redo dropped behind a failed edit says: that edit's reason, and what to do. */
function dropped(dir: "undo" | "redo", reason: string | undefined): string {
  const why = reason?.replace(/^Not saved:\s*/, "").replace(/\.\s*$/, "");
  return `Nothing ${dir === "undo" ? "undone" : "redone"}. The last change didn't save${why ? `: ${why}` : ""}. Fix it and try again.`;
}
let stepping: Promise<unknown> | null = null;

/** viewOf is the screen and form factor showing for selection sel. */
function viewOf(sel: Selection, ops: EditOp[]): Step["view"] {
  const r = route.value;
  const explicit = ops.find(op => op.widget || op.screen);
  const widget = explicit?.widget || (explicit?.screen ? undefined : r.name === "widgets" ? r.widget : sel.widget);
  if (widget !== undefined) return { widget };
  const screen = explicit?.screen || sel.screen || (r.name === "screens" ? r.screen : undefined);
  if (screen === undefined) return {};
  const s = app.model.value?.screens.find((x) => x.id === screen);
  const c = chosen.value;
  const formFactor = s ? formFactorOf(s) : c?.screen === screen ? c.formFactor : undefined;
  return formFactor ? { screen, formFactor } : { screen };
}

/** selectionFor drops stale selections from another document after route navigation. */
function selectionFor(view: Step["view"], selection: Selection): Selection {
  const target = view.widget !== undefined ? { widget: view.widget } : view.screen !== undefined ? { screen: view.screen } : undefined;
  return target && !sameTarget(selection, target) ? targetSelection(target) : selection;
}

function deferForScreenDraft(): boolean {
  if (!screenDraft.peek()) return false;
  app.notice.value = "Save or discard the draft in Screens before changing saved files.";
  return true;
}

/**
 * draftSaved saves the desktop's pending property changes ahead of another
 * edit, which is made to the layout they are in: true once none is left. A
 * draft that cannot be saved stays, and the notice says why the edit waits.
 */
async function draftSaved(): Promise<boolean> {
  const draft = screenDraft.peek();
  if (!draft) return true;
  const reads = app.reads.peek();
  await saveScreenDraft();
  if (reads !== app.reads.peek()) return false;
  const left = screenDraft.peek();
  if (!left) {
    const count = draft.ops.length;
    app.notice.value = `Saved ${count === 1 ? "your pending change" : `your ${count} pending changes`} first. Undo steps back through both.`;
    return true;
  }
  app.notice.value = left.phase === "saving" ? "Your pending changes are still being saved. Try again in a moment." : `Not changed: your pending changes can't be saved yet. ${left.message ?? "Save or discard them first."}`;
  return false;
}

/**
 * edit runs ops through core, reports the outcome in the status line, and,
 * once they are in memory (saved, kept for download, or kept unsaved after a
 * failed save, for Save again), records a step. A caller that
 * changes the selection before calling edit passes the one it started from
 * as sel.before, or undo restores the wrong one.
 */
export async function edit(
  ops: EditOp[],
  sel?: { before?: Selection; after?: Selection; beforeRoute?: Route; afterRoute?: Route },
): Promise<EditOutcome> {
  if (screenDraft.peek() && !(await draftSaved())) return "discarded";
  return (await record((onChange) => app.applyEdit(ops, onChange), sel, ops)).outcome;
}

/** What record did: the change's outcome, the step it recorded (none when nothing changed), and why it failed. */
interface Recorded {
  outcome: EditOutcome;
  step?: Step | undefined;
  reason?: string | undefined;
}

/**
 * record runs a change start makes (handing it the listener that hears
 * what changed), reports the outcome in the status line, and records a step
 * for what it changed in memory, as edit says.
 */
async function record(
  start: (onChange: (c: FileChange) => void) => Promise<EditOutcome>,
  sel?: { before?: Selection; after?: Selection; beforeRoute?: Route; afterRoute?: Route },
  ops: EditOp[] = [],
): Promise<Recorded> {
  // The change was asked of this project. Waiting out an undo or redo is a wait
  // in which another may be opened, and a change then must not land in it.
  const reads = app.reads.value;
  while (stepping) await stepping.catch(() => undefined);
  if (reads !== app.reads.value) return { outcome: "discarded" };
  const flag: { failed: boolean; reason?: string } = { failed: false };
  const work = (async (): Promise<Recorded> => {
    const requestedSelection = sel?.before ?? app.selection.value;
    const view = viewOf(requestedSelection, ops);
    const changesDocument = ops.some(op => ["addWidget", "removeWidget", "renameScreen", "removeScreen", "removeFlow"].includes(op.op));
    const selectBefore = changesDocument ? requestedSelection : selectionFor(view, requestedSelection);
    let recorded: Step | undefined;
    const outcome = await run(
      start((change) => {
        const differs = Object.keys(change.after).some((p) => change.after[p] !== change.before[p]);
        if (differs) recorded = { change, selectBefore, selectAfter: changesDocument ? sel?.after ?? app.selection.value : selectionFor(view, sel?.after ?? app.selection.value), view, ...(sel?.beforeRoute ? { beforeRoute: sel.beforeRoute } : {}), ...(sel?.afterRoute ? { afterRoute: sel.afterRoute } : {}) };
      }),
      () => reads === app.reads.value,
    );
    if (recorded && reads === app.reads.value) {
      undos.value = [...undos.value, recorded].slice(-MAX_STEPS);
      redos.value = [];
    }
    flag.failed = !recorded && outcome !== "saved" && outcome !== "pending" && reads === app.reads.value;
    if (flag.failed && saveStatus.value !== null) flag.reason = saveStatus.value;
    // Another project opened meanwhile: whatever the change did is no news about the one now open.
    return reads === app.reads.value ? { outcome, step: recorded, reason: flag.reason } : { outcome: "discarded" };
  })();
  running.set(work, flag);
  const done = () => running.delete(work);
  work.then(done, done);
  return work;
}

/**
 * projectCommand runs one of the Project menu's commands (Fix Problems,
 * Format Files, Generate Pages) as an undoable step, as edit runs an edit,
 * and says how it went in the notice, which every view shows (the status
 * line is the screen editor's alone): how many files it changed, that none
 * needed it, or why core refused it. A failed save says so itself, with
 * Save again.
 */
export async function projectCommand(
  start: (onChange: (c: FileChange) => void) => Promise<EditOutcome>,
  done: string,
  options?: { commitScreenDraft: true },
): Promise<EditOutcome> {
  if (!options?.commitScreenDraft && deferForScreenDraft()) return "discarded";
  const reads = app.reads.value;
  // Only a refusal (core's, or no project) is this command's own news; a
  // save that failed, this one's or an earlier one's it retried, already put
  // up its recovery notice (state.ts), with Save again.
  let refused = false;
  const { outcome, step, reason } = await record((onChange) =>
    start(onChange).catch((err: unknown) => {
      refused = true;
      throw err;
    }),
  );
  if (reads !== app.reads.value) return "discarded";
  if (outcome === "saved" || outcome === "pending") {
    const count = step ? Object.keys(step.change.after).filter((p) => step.change.after[p] !== step.change.before[p]).length : 0;
    app.notice.value = count === 0 ? `Nothing to change: already ${done}.` : `${done.charAt(0).toUpperCase()}${done.slice(1)} ${count} ${count === 1 ? "file" : "files"}.`;
  } else if (outcome === "failed" && refused && reason) {
    app.notice.value = `Not ${done}: ${reason.replace(/^Not saved:\s*/, "")}`;
  }
  return outcome;
}

/**
 * undoKeysElsewhere runs Mod+Z and its redo keys in the views other than
 * Screens (which runs its own, Screens.tsx undoKeys), so a Project menu
 * command run from the gallery, flows or app map can be undone there, and
 * says in the notice what it did. It hears the window's keys, the desktop
 * menu's Undo and Redo among them (host/desktop-edit.ts presses them); a
 * text field or dialog keeps its own (undoKey).
 */
export function undoKeysElsewhere(e: KeyboardEvent): void {
  if (route.value.name === "screens" || app.host.value === null) return;
  const what = undoKey(e);
  if (!what || !(editsRunning() || (what === "undo" ? canUndo.value : canRedo.value))) return;
  e.preventDefault();
  const reads = app.reads.value;
  void (what === "undo" ? undo() : redo()).then((outcome) => {
    // Failed writes and confirmations already explain their cause and recovery.
    if (reads === app.reads.value && (outcome === "saved" || outcome === "pending" || outcome === null)) app.notice.value = saveStatus.value;
  });
}

/**
 * goBack shows the screen and form factor of a step's edit, its selection
 * sel selected, and says said there, then also. When that moves the view
 * (another screen, form factor or tab), it says where to: "Undone on
 * trip.timeline · web-wide", so a screen-reader user hears where they now are.
 */
function goBack(top: Step, sel: Selection, said: string, also?: string, origin?: Route): void {
  const screen = sel.screen ?? top.view.screen;
  const tail = also ? `. ${also}` : "";
  app.selection.value = sel;
  if (origin?.name === "screens" && origin.screen === undefined && sel.screen === undefined) {
    saveStatus.value = `${said}${tail}`;
    navigate(origin);
    return;
  }
  if (origin?.name === "flows" || origin?.name === "flowEdit") {
    saveStatus.value = `${said}${origin.name === "flowEdit" ? `. The flow ${origin.flow} is back.` : ""}${tail}`;
    navigate(origin);
    return;
  }
  const widget = sel.widget ?? (sel.screen === undefined && app.model.peek()?.widgets.some(value => value.id === top.view.widget) ? top.view.widget : undefined);
  if (widget !== undefined) {
    const current = route.value;
    const here = current.name === "widgets" && current.widget === widget;
    const text = `${said}${here ? "" : ` on widget ${widget}`}${tail}`;
    if (here) saveStatus.value = text;
    else {
      sayOnTarget({ widget }, text);
      navigate({ name: "widgets", widget });
    }
    return;
  }
  if (screen === undefined) {
    saveStatus.value = `${said}${tail}`;
    return;
  }
  const r = route.value;
  const here = r.name === "screens" && r.screen === screen;
  const s = app.model.value?.screens.find((x) => x.id === screen);
  const showing = s ? formFactorOf(s) : chosen.value?.screen === screen ? chosen.value.formFactor : undefined;
  const formFactor = top.view.screen === screen ? top.view.formFactor : undefined;
  if (formFactor) chosen.value = { screen, formFactor };
  const moved = !here || (formFactor !== undefined && formFactor !== showing) || tab.value !== "layout";
  tab.value = "layout";
  const where = !here ? (formFactor ? `${screen} · ${formFactor}` : screen) : (formFactor ?? showing ?? "the layout");
  const text = `${said}${moved ? ` on ${where}` : ""}${tail}`;
  if (here) {
    saveStatus.value = text;
    return;
  }
  sayOn(screen, text);
  navigate({ name: "screens", screen });
}

async function apply(dir: "undo" | "redo"): Promise<EditOutcome | null> {
  const from = dir === "undo" ? undos : redos;
  const other = dir === "undo" ? redos : undos;
  const top = from.value.at(-1);
  if (!top) return null;
  const { before, after } = top.change;
  const reads = app.reads.value;
  let stale = false;
  const outcome = await run(
    app.applyChanges(dir === "undo" ? before : after, undefined, dir === "undo" ? after : before).catch((err: unknown) => {
      if (!(err instanceof FilesChanged)) throw err;
      stale = true;
      return "discarded" as const;
    }),
    () => reads === app.reads.value,
  );
  if (stale) {
    // Checked in the save queue, after whatever was queued before it.
    if (reads !== app.reads.value) return null; // another project is open: nothing to clear or say
    clear();
    saveStatus.value = `Can't ${dir}: the files changed since that edit.`;
    return null;
  }
  if (reads !== app.reads.value) return outcome; // reloaded meanwhile: the history is already cleared
  // A failed save after the texts were applied (the write or a stat threw)
  // leaves them in memory, unsaved, for Save again or download: the step has
  // happened as far as what the app holds goes, so it moves too, or a later
  // save would persist texts the stacks do not describe. A failure that
  // applied nothing (no project open) must not move it.
  const target = dir === "undo" ? before : after;
  const kept =
    outcome === "failed" &&
    Object.entries(target).every(([p, text]) => (Object.hasOwn(app.files.value, p) ? app.files.value[p] : null) === text);
  if (outcome === "saved" || outcome === "pending" || kept) {
    from.value = from.value.filter((s) => s !== top);
    other.value = [...other.value, top];
    stepped.value++;
    // The save-failure notice stays in the status line; "Undone" would hide it.
    // On a view-only host it says the change was kept for download too: one must not hide the other.
    const sel = dir === "undo" ? top.selectBefore : top.selectAfter;
    const origin = dir === "undo" ? top.beforeRoute : top.afterRoute;
    if (kept) goBack(top, sel, saveStatus.value ?? words(outcome), undefined, origin);
    else goBack(top, sel, dir === "undo" ? "Undone" : "Redone", outcome === "pending" ? words(outcome) : undefined, origin);
  }
  return outcome;
}

function step(dir: "undo" | "redo"): Promise<EditOutcome | null> {
  if (stepping) return Promise.resolve(null);
  const ahead = [...running];
  if (ahead.length === 0 && (dir === "undo" ? undos : redos).value.length === 0) return Promise.resolve(null);
  const reads = app.reads.value;
  const go = (async () => {
    if (ahead.length > 0) await Promise.allSettled(ahead.map(([work]) => work));
    const failed = ahead.filter(([, flag]) => flag.failed).at(-1)?.[1];
    if (failed) {
      if (reads === app.reads.value) saveStatus.value = dropped(dir, failed.reason);
      return null;
    }
    return deferForScreenDraft() ? null : apply(dir);
  })();
  stepping = go;
  const done = () => {
    if (stepping === go) stepping = null;
  };
  go.then(done, done);
  return go;
}

/** editsRunning reports whether an edit is still running: an undo or redo asked for now waits for it, and may then have a step. */
export function editsRunning(): boolean {
  return running.size > 0;
}

/** undo reverts the last recorded edit (after any edit still running); null when there is none, the files changed since, or an edit it waited for failed. */
export function undo(): Promise<EditOutcome | null> {
  return step("undo");
}

/** redo applies the edit last undone (after any edit still running); null when there is none, the files changed since, or an edit it waited for failed. */
export function redo(): Promise<EditOutcome | null> {
  return step("redo");
}

/**
 * listenProjectUndo hears project undo/redo outside Screens, which owns its
 * canvas focus restoration. Text fields keep their own history. Returns the
 * listener cleanup for the app's project lifetime.
 */
export function listenProjectUndo(doc: Document): () => void {
  doc.addEventListener("keydown", undoKeysElsewhere);
  return () => doc.removeEventListener("keydown", undoKeysElsewhere);
}

/**
 * undoKey says what a key press asks for: Mod+Z undo, Mod+Shift+Z or Ctrl+Y
 * redo. Text fields, selects and contenteditable keep their own undo, and a
 * key held down or a press something handled already asks for nothing; a
 * dialog (the New screen form) is not the view's to undo in.
 */
export function undoKey(e: KeyboardEvent): "undo" | "redo" | null {
  if (e.repeat || e.defaultPrevented) return null;
  const t = e.composedPath()[0] ?? e.target;
  if (t instanceof Element && t.closest("input, textarea, select, [contenteditable], dialog")) return null;
  const mod = e.metaKey || e.ctrlKey;
  if (!mod || e.altKey) return null;
  const key = e.key.toLowerCase();
  if (key === "z") return e.shiftKey ? "redo" : "undo";
  if (key === "y" && e.ctrlKey && !e.shiftKey) return "redo";
  return null;
}
