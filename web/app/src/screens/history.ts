// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Undo and redo for everything Starboard saves. Every edit goes through
// edit(), projectCommand() or recorded() here, which record the files it
// changed (undo-steps.ts), as core wrote them, with the selection before and
// after and the screen and form factor it was made on. Undo and redo write
// back only those recorded texts (app.applyStep), and only when the files
// the step touches still hold what it left once its turn in the save queue
// comes: if anything else changed one since (an agent, an editor, a pull),
// nothing is written, that step is forgotten, and the ones under it stay.
// The generated pages are made again rather than checked. An undo or redo
// goes back to the screen and form factor of its edit, so what it changes
// is in view.

import { computed, effect, signal } from "@preact/signals";
import type { EditOp } from "@c65llc/starboard-core";

import { navigate, route } from "../router.ts";
import type { Route } from "../router.ts";
import { FilesChanged, unmadeNotice } from "../state.ts";
import type { EditOutcome, FileChange, Selection } from "../state.ts";
import { app, hasDraftOf } from "../store.ts";
import { historyShown } from "../file-history.ts";
import { blockedNotice, createUndoSteps, MAX_STEPS, menuTitle, saveAs, undoKey } from "../undo-steps.ts";
import type { Texts } from "../undo-steps.ts";
import { opsLabel, opsMergeKey } from "./step-label.ts";
import { saveScreenDraft, screenDraft, undoScreenDraft } from "./studio-draft.ts";
import { sameTarget, targetSelection } from "./target.ts";
import { chosen, formFactorOf, run, saveStatus, sayOn, sayOnTarget, tab, words } from "./editor.ts";

/** Where a step was made: what was selected and showing, for undo to go back to. */
interface Place {
  selectBefore: Selection;
  selectAfter: Selection;
  /** The originating route when an empty selection cannot identify a document. */
  beforeRoute?: Route;
  /** The destination route when a lifecycle change leaves no selected document. */
  afterRoute?: Route;
  /** The screen and form factor showing when the edit was made. */
  view: { screen?: string; widget?: string; formFactor?: string };
}

export { MAX_STEPS, undoKey };

const steps = createUndoSteps<Place>({
  mergePlaces: (first, last) => ({ ...last, selectBefore: first.selectBefore, ...(first.beforeRoute ? { beforeRoute: first.beforeRoute } : {}) }),
});

/** An unsaved draft's last change is what Undo takes first; the saved steps under it wait until it is gone. */
export const canUndo = computed(() => screenDraft.value !== null || steps.canUndo.value);
export const canRedo = computed(() => screenDraft.value === null && steps.canRedo.value);
export const undoLabel = computed(() => (screenDraft.value ? opsLabel(screenDraft.value.ops.slice(-1)) : steps.undoLabel.value));
export const redoLabel = computed(() => (screenDraft.value ? null : steps.redoLabel.value));

/** Whether the last edit deleted a flow, so an Undo now brings the flow back. */
export const lastDeletedFlow = computed(() => steps.undos.value.at(-1)?.place.afterRoute?.name === "flows");

/** How many undos and redos have been applied: a view clears what it said about the edit before. */
export const stepped = signal(0);

// Another project's steps are not this one's. A reload of the same project
// keeps them: each is checked against the files when its turn comes. The
// VS Code panel's extension takes only the inverse of a write made since the
// page last read the project, so there a reload forgets them too.
const project = computed(() => `${app.projectSession.value}${app.host.value?.kind === "vscode" ? `/${app.reads.value}` : ""}`);
let seenProject = project.value;
effect(() => {
  if (project.value === seenProject) return;
  seenProject = project.value;
  steps.clear();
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
function viewOf(sel: Selection, ops: EditOp[]): Place["view"] {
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
function selectionFor(view: Place["view"], selection: Selection): Selection {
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

/** What record did: the change's outcome, and why it failed. */
interface Recorded {
  outcome: EditOutcome;
  /** How many files it changed. */
  changed: number;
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
  label: string = opsLabel(ops),
): Promise<Recorded> {
  // The change was asked of this project. Waiting out an undo or redo is a wait
  // in which another may be opened, and a change then must not land in it.
  const reads = app.reads.value;
  const mine = project.value;
  while (stepping) await stepping.catch(() => undefined);
  if (reads !== app.reads.value) return { outcome: "discarded", changed: 0 };
  const flag: { failed: boolean; reason?: string } = { failed: false };
  const work = (async (): Promise<Recorded> => {
    const requestedSelection = sel?.before ?? app.selection.value;
    const view = viewOf(requestedSelection, ops);
    const changesDocument = ops.some(op => ["addWidget", "removeWidget", "renameScreen", "removeScreen", "removeFlow"].includes(op.op));
    const selectBefore = changesDocument ? requestedSelection : selectionFor(view, requestedSelection);
    let made: { change: FileChange; place: Place } | undefined;
    let changed = 0;
    const outcome = await run(
      saveAs(label, () => start((change) => {
        changed = Object.keys(change.after).filter((p) => change.after[p] !== change.before[p]).length;
        if (changed > 0) made = { change, place: { selectBefore, selectAfter: changesDocument ? sel?.after ?? app.selection.value : selectionFor(view, sel?.after ?? app.selection.value), view, ...(sel?.beforeRoute ? { beforeRoute: sel.beforeRoute } : {}), ...(sel?.afterRoute ? { afterRoute: sel.afterRoute } : {}) } };
      })),
      () => reads === app.reads.value,
    );
    if (made && mine === project.value) {
      // VS Code takes back whole writes only, so a step there is always one.
      steps.record({ label, ...made.change, place: made.place, merge: app.host.peek()?.kind === "vscode" ? undefined : opsMergeKey(ops) });
    }
    flag.failed = !made && outcome !== "saved" && outcome !== "pending" && reads === app.reads.value;
    if (flag.failed && saveStatus.value !== null) flag.reason = saveStatus.value;
    // Another project opened meanwhile: whatever the change did is no news about the one now open.
    return reads === app.reads.value ? { outcome, changed, reason: flag.reason } : { outcome: "discarded", changed: 0 };
  })();
  running.set(work, flag);
  const done = () => running.delete(work);
  work.then(done, done);
  return work;
}

/** The Project menu's commands, as the Edit menu names their steps, by what they say they did. */
const COMMANDS: Readonly<Record<string, string>> = { fixed: "Fix Problems", formatted: "Format Files", generated: "Generate Pages", linked: "Link Tokens" };

/**
 * recorded runs a change made elsewhere (the flow editor, the Source tab, an
 * agent's proposal) as an undoable step called label, leaving what it says
 * of the outcome to the caller; a refusal rejects, as start's did.
 */
export async function recorded(
  label: string,
  start: (onChange: (c: FileChange) => void) => Promise<EditOutcome>,
  sel?: { before?: Selection; after?: Selection; beforeRoute?: Route; afterRoute?: Route },
): Promise<EditOutcome> {
  const said = saveStatus.peek();
  let refusal: { cause: unknown } | undefined;
  const { outcome } = await record(
    (onChange) =>
      start(onChange).catch((cause: unknown) => {
        refusal = { cause };
        throw cause;
      }),
    sel,
    [],
    label,
  );
  saveStatus.value = said;
  if (refusal) throw refusal.cause;
  return outcome;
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
  options: { commitScreenDraft?: true; label?: string } = {},
): Promise<EditOutcome> {
  if (!options.commitScreenDraft && deferForScreenDraft()) return "discarded";
  const reads = app.reads.value;
  // Only a refusal (core's, or no project) is this command's own news; a
  // save that failed, this one's or an earlier one's it retried, already put
  // up its recovery notice (state.ts), with Save again.
  let refused = false;
  const { outcome, changed: count, reason } = await record(
    (onChange) =>
      start(onChange).catch((err: unknown) => {
        refused = true;
        throw err;
      }),
    undefined,
    [],
    options.label ?? COMMANDS[done] ?? "Change",
  );
  if (reads !== app.reads.value) return "discarded";
  if (outcome === "saved" || outcome === "pending") {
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
    if (reads === app.reads.value && (outcome === "saved" || outcome === "pending" || outcome === null)) sayStepped();
  });
}

/**
 * goBack shows the screen and form factor of a step's edit, its selection
 * sel selected, and says said there, then also. When that moves the view
 * (another screen, form factor or tab), it says where to: "Undone on
 * trip.timeline · web-wide", so a screen-reader user hears where they now are.
 */
function goBack(top: Place, sel: Selection, said: string, also?: string, origin?: Route): void {
  const screen = sel.screen ?? top.view.screen;
  const tail = also ? `. ${also}` : "";
  app.selection.value = sel;
  if (origin?.name === "screens" && origin.screen === undefined && sel.screen === undefined) {
    saveStatus.value = `${said}${tail}`;
    navigate(origin);
    return;
  }
  if (origin?.name === "flows" || origin?.name === "flowEdit") {
    // Undone in the flow's own editor, there is no going back to it to speak of.
    const isHere = origin.name === "flowEdit" && route.value.name === "flowEdit" && route.value.flow === origin.flow;
    saveStatus.value = `${said}${origin.name === "flowEdit" && !isHere ? `. The flow ${origin.flow} is back.` : ""}${tail}`;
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

/** What the last step says when the generated pages could not be made again; null when they were. */
let unmadeStep: string | null = null;

/** sayStepped puts what the last step did in the notice, for a view without the status line. */
export function sayStepped(): void {
  app.notice.value = unmadeStep ?? saveStatus.peek();
}

async function apply(dir: "undo" | "redo"): Promise<EditOutcome | null> {
  const top = steps.next(dir);
  if (!top) return null;
  unmadeStep = null;
  // Its autosave would write the draft over what the step puts back.
  const drafted = Object.keys(top.after).find(hasDraftOf);
  if (drafted !== undefined) {
    saveStatus.value = `Not ${dir === "undo" ? "undone" : "redone"}: what you typed in ${drafted} is not saved yet. Save it or take it back in Flows, then ${dir}.`;
    return null;
  }
  const reads = app.reads.value;
  const mine = project.value;
  let wrote: Texts = {};
  let changedPath: string | undefined;
  let unmade: string | null = null;
  const outcome = await run(
    saveAs(menuTitle(dir, top.label), () => app.applyStep(dir, top, (change) => { wrote = change.after; }, (cause) => { unmade = cause; })).catch((err: unknown) => {
      if (!(err instanceof FilesChanged)) throw err;
      changedPath = err.path ?? "a file";
      return "discarded" as const;
    }),
    () => reads === app.reads.value,
  );
  if (changedPath !== undefined) {
    // Checked in the save queue, after whatever was queued before it.
    if (mine !== project.value) return null; // another project is open: nothing to forget or say
    steps.drop(top);
    saveStatus.value = blockedNotice(dir, top.label, changedPath, historyShown());
    return null;
  }
  if (mine !== project.value) return outcome; // another project is open
  // A failed save after the texts were applied (the write or a stat threw)
  // leaves them in memory, unsaved, for Save again or download: the step has
  // happened as far as what the app holds goes, so it moves too, or a later
  // save would persist texts the stacks do not describe. A failure that
  // applied nothing (no project open) must not move it.
  const kept = outcome === "failed" && Object.keys(wrote).length > 0;
  if (outcome === "saved" || outcome === "pending" || kept) {
    steps.took(dir, top);
    stepped.value++;
    // The save-failure notice stays in the status line; "Undone" would hide it.
    // On a view-only host it says the change was kept for download too: one must not hide the other.
    const sel = dir === "undo" ? top.place.selectBefore : top.place.selectAfter;
    const origin = dir === "undo" ? top.place.beforeRoute : top.place.afterRoute;
    if (kept) goBack(top.place, sel, saveStatus.value ?? words(outcome), undefined, origin);
    else goBack(top.place, sel, dir === "undo" ? "Undone" : "Redone", outcome === "pending" ? words(outcome) : undefined, origin);
    if (unmade !== null && !kept) {
      unmadeStep = `${dir === "undo" ? "Undone" : "Redone"}. ${unmadeNotice(unmade)}`;
      app.notice.value = unmadeStep;
    }
  }
  return outcome;
}

function step(dir: "undo" | "redo"): Promise<EditOutcome | null> {
  if (stepping) return Promise.resolve(null);
  const ahead = [...running];
  if (ahead.length === 0 && !(dir === "undo" ? canUndo : canRedo).value) return Promise.resolve(null);
  const reads = app.reads.value;
  const mine = project.value;
  const go = (async () => {
    if (ahead.length > 0) await Promise.allSettled(ahead.map(([work]) => work));
    const failed = ahead.filter(([, flag]) => flag.failed).at(-1)?.[1];
    if (failed) {
      if (reads === app.reads.value) saveStatus.value = dropped(dir, failed.reason);
      return null;
    }
    if (mine !== project.value) return null; // another project is open: its draft and steps are not what was asked about
    if (dir === "undo" && screenDraft.peek()) {
      saveStatus.value = (await undoScreenDraft()) ? "Undone in the draft" : "Your pending changes are still being saved. Try again in a moment.";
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
