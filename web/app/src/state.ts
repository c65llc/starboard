// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The app's state, as signals: the open host, its files, the model and
// lint core derives from them, what is not yet saved, and the selection.
// Every change goes edit (in core) → files → host.write, and each write is
// preceded by a stat of the files it touches: if one changed on disk since
// it was read (an agent or an editor wrote it), the app reloads instead of
// overwriting it and says "Reloaded: changed on disk".
//
// Saves, reloads and the focus check run one at a time, in order, through
// one queue: otherwise a focus check could stat a file between a save's
// write and its re-stamp and mistake the app's own write for an outside
// one, or two edits could start from the same files and the later one
// drop the earlier. Opening a project is not queued; it bumps generation,
// and queued work checks generation after every await and stops touching
// state once it has moved on.

import { batch, computed, signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { EditOp, Files, LintResult, Model, StarboardCore } from "@c65llc/starboard-core";

import { DEFAULT_CONTENT, isGenerated as isGeneratedIn } from "./host/host.ts";
import type { Host, Stamp } from "./host/host.ts";
import { editChanges, editWithoutNewWidgetErrors } from "./edits/validate.ts";
import { blockedBy, checkShown, saveLabel, sides, textIn } from "./undo-steps.ts";
import type { Direction, Texts } from "./undo-steps.ts";

/** The part of core the state calls. */
export type StateCore = Pick<StarboardCore, "edit" | "fix" | "format" | "generate" | "lint" | "model" | "linkWidget"> & {
  /** Host-owned validation; remote ports validate against their authoritative read. */
  editValidated?: StarboardCore["edit"];
};

export const RELOADED_NOTICE = "Reloaded: changed on disk";

/** What is selected; each view reads the parts it shows. */
export interface Selection {
  screen?: string;
  widget?: string;
  region?: string;
  flow?: string;
}

/**
 * What one change did to the files: each changed path's text before (null
 * when the file was absent) and after (null when it was deleted).
 */
export interface FileChange {
  before: Record<string, string | null>;
  after: Record<string, string | null>;
}

/**
 * saved: written. pending: kept for download (view-only host). reloaded: a
 * file had changed on disk, nothing written. failed: the host refused the
 * write, or a stat before or after it threw (the notice says whether the
 * write landed); the change stays in files, dirty and unsaved for retrySave.
 * discarded: another project was opened before the edit finished.
 */
export type EditOutcome = "saved" | "pending" | "reloaded" | "failed" | "discarded";

/** An external operation retains original execution and refresh failures separately. */
export type ExternalOutcome<T> =
  | { kind: "completed"; value: T }
  | { kind: "failed"; cause: unknown; reloadCause?: unknown }
  | { kind: "reload-failed"; value: T; cause: unknown }
  | { kind: "discarded" }
  | { kind: "refused"; message: string };

function reason(err: unknown): string {
  return err instanceof Error && err.message ? err.message : String(err);
}

/**
 * A change given with the texts it expects (applyChanges' expected) found
 * other texts once its turn in the save queue came: nothing was written.
 */
export class FilesChanged extends Error {
  override name = "FilesChanged";
  /** The first file found changed, when it is one file that says so (applyStep). */
  readonly path: string | undefined;
  constructor(message: string, path?: string) {
    super(message);
    this.path = path;
  }
}

/** The notice when a write fails, with the host's reason. */
export function notSavedNotice(err: unknown): string {
  return `Not saved: ${reason(err)} Your change is kept; fix the cause, then save again.`;
}

/**
 * The notice when a write landed but the stat after it failed, so the app
 * could not take the files' new stamps. Save again reads them back.
 */
export function notConfirmedNotice(err: unknown): string {
  return (
    `Saved, not confirmed: ${reason(err)} The change reached the folder, but Starboard could not check it; ` +
    `save again to confirm.`
  );
}

/** needsRetry reports whether notice is one Save again (retrySave) answers. */
export function needsRetry(notice: string | null): boolean {
  return notice !== null && (notice.startsWith("Not saved:") || notice.startsWith("Saved, not confirmed:"));
}

/** The notice when checking the files on disk (on focus) fails, with the host's reason. */
export function checkFailedNotice(err: unknown): string {
  return (
    `Could not check the files on disk: ${reason(err)} Starboard checks again before each save; ` +
    `if this goes on, reconnect the folder.`
  );
}

function same(a: Stamp | null, b: Stamp | null): boolean {
  return a === b || (a !== null && b !== null && a.mtime === b.mtime && a.size === b.size);
}

/** unmadeNotice says that an undo, a redo or a restore could not make the generated pages again, why, and what to do. */
export function unmadeNotice(cause: string): string {
  return `The generated pages were left as they were: ${cause.replace(/\.$/, "")}. Fix that, then choose Generate Pages.`;
}

export function createState(core: StateCore) {
  const host = signal<Host | null>(null);
  // Always frozen: a change replaces it, and core encodes a frozen project once for all it is asked of it.
  const files = signal<Files>(Object.freeze({}));
  const model = signal<Model | null>(null);
  const modelHost = signal<Host | null>(null);
  // The previous model can remain on screen during a load, but belongs to its original checkout.
  const currentModel = computed(() => modelHost.value === host.value ? model.value : null);
  const lint = signal<LintResult | null>(null);
  /** Paths changed but not yet on disk: being written, or pending download. */
  const dirty = signal<ReadonlySet<string>>(new Set());
  const selection = signal<Selection>({});
  const notice = signal<string | null>(null);
  /**
   * Counts each fresh read of the host (open, reload), not saves: an editor
   * holding its own draft drops it when this moves, since the draft is of
   * files that are gone (src/flows/session.ts).
   */
  const reads = signal(0);
  /** Counts project open/close intents, including pending opens; reloads retain it. */
  const projectSession = signal(0);

  // The stamp of each file as last read or written. Files the host lists by
  // name only (Host.listedOnly) are not stamped: they are never written,
  // and stating every file under a root would be slow. An empty file read
  // in full is stamped like any other. loaded is every path read, so an
  // unstamped one is not mistaken for a new file.
  let stamps = new Map<string, Stamp | null>();
  let loaded = new Set<string>();
  // What the app wrote, or tried to, whose stamp it could not take: a write
  // that failed part way, or a stat after a write that threw. Their stamps
  // stay as before the write; when a stat then differs, the file is read
  // back, and only text other than the app's own counts as changed on disk.
  let unverified = new Map<string, string | null>();
  // Bumped by every open, reload and close, so a late answer for an older
  // project or an older read never overwrites a newer one.
  let generation = 0;
  // The generation of an open still reading its host, if any: a queued
  // focus check or reload then has nothing to do (the open reads afresh),
  // and must not compare the old host's files or reload it over the open.
  let opening: number | null = null;
  // Changes whose write failed, kept until a later write lands.
  let unsaved: Record<string, string | null> = {};
  // The tail of the queue saves, reloads and focus checks run on.
  let tail: Promise<unknown> = Promise.resolve();

  /** serial runs task after everything queued before it, whatever they did. */
  function serial<T>(task: () => Promise<T>): Promise<T> {
    const run = tail.then(task, task);
    tail = run.catch(() => undefined);
    return run;
  }

  async function stampAll(h: Host, f: Files): Promise<Map<string, Stamp | null>> {
    const listed = h.listedOnly?.() ?? new Set<string>();
    const paths = Object.keys(f).filter((p) => !listed.has(p));
    const got = await Promise.all(paths.map((p) => h.stat(p)));
    return new Map(paths.map((p, i) => [p, got[i] ?? null]));
  }

  /** derive lints and models f, unless something newer has started meanwhile. */
  async function derive(f: Files, gen: number): Promise<void> {
    const [m, l] = await Promise.all([core.model(f), core.lint(f)]);
    if (gen !== generation) return;
    batch(() => {
      modelHost.value = host.peek();
      model.value = m;
      lint.value = l;
    });
  }

  /** load reads h afresh, as generation gen. */
  async function load(h: Host, gen: number): Promise<boolean> {
    const f = await h.readAll();
    const s = await stampAll(h, f);
    if (gen !== generation) return false;
    stamps = s;
    loaded = new Set(Object.keys(f));
    unverified = new Map();
    unsaved = {};
    batch(() => {
      host.value = h;
      files.value = Object.freeze({ ...f });
      dirty.value = new Set();
      reads.value++;
    });
    await derive(f, gen);
    return true;
  }

  /** open makes h the project, replacing any open one. */
  async function open(h: Host): Promise<void> {
    const gen = ++generation;
    opening = gen;
    projectSession.value++;
    notice.value = null;
    try {
      await load(h, gen);
    } finally {
      if (opening === gen) opening = null;
    }
  }

  /** reloadNow reads the open host again and shows the changed-on-disk notice; callers hold the queue. */
  async function reloadNow(): Promise<void> {
    const h = host.value;
    if (!h || opening !== null) return;
    const gen = ++generation;
    if (await load(h, gen)) notice.value = RELOADED_NOTICE;
  }

  /**
   * reload reads the open host again, after any save in progress, unless
   * another project was opened (or the host read afresh) meanwhile.
   */
  function reload(): Promise<void> {
    const gen = generation;
    return serial(() => (gen === generation ? reloadNow() : Promise.resolve()));
  }

  /**
   * changedOnDisk reports whether any of paths differs from its stamp.
   * Unstamped files have no stamp to differ from. A differing file the app
   * itself wrote unverified is read back (alone, when the host can read one
   * file): holding the app's text, it takes the new stamp; holding anything
   * else, it has changed. Once generation moves past gen it stops, touching
   * nothing, and reports false; its callers check generation themselves.
   */
  async function changedOnDisk(h: Host, paths: string[], gen: number): Promise<boolean> {
    let disk: Files | undefined;
    for (const path of paths) {
      if (!stamps.has(path) && loaded.has(path) && !unverified.has(path)) continue;
      const now = await h.stat(path);
      if (gen !== generation) return false;
      if (same(now, stamps.get(path) ?? null)) continue;
      if (!unverified.has(path)) return true;
      let text: string | null;
      if (h.read) {
        text = await h.read(path);
      } else {
        disk ??= await h.readAll();
        text = Object.hasOwn(disk, path) ? (disk[path] as string) : null;
      }
      if (gen !== generation) return false;
      if (text !== unverified.get(path)) return true;
      stamps.set(path, now);
      unverified.delete(path);
    }
    return false;
  }

  /**
   * save writes changes plus any earlier unsaved ones, as generation gen
   * on host h, after checking none changed on disk. Callers hold the queue.
   */
  async function save(h: Host, gen: number, changes: Record<string, string | null>, label: string): Promise<EditOutcome> {
    const all = { ...unsaved, ...changes };
    const paths = Object.keys(all);
    // Anything that goes wrong keeps the change for retrySave and says so,
    // whether the write itself failed or a stat around it threw (access
    // revoked mid-session, say).
    const fail = (err: unknown, say = notSavedNotice): EditOutcome => {
      if (gen !== generation) return "discarded";
      unsaved = all;
      notice.value = say(err);
      return "failed";
    };
    let changed: boolean;
    try {
      changed = await changedOnDisk(h, paths, gen);
    } catch (err) {
      return fail(err);
    }
    if (gen !== generation) return "discarded";
    if (changed) {
      await reloadNow();
      return "reloaded";
    }
    // If the write fails part way (a host writes file by file) or the stat
    // after it throws, every path keeps its stamp from before the write and
    // is marked unverified: the next check reads back any whose stat moved,
    // so the app's own write is not taken for an outside one, and an
    // outside edit made meanwhile still reloads instead of being overwritten.
    const markUnverified = () => {
      if (gen === generation) for (const p of paths) unverified.set(p, all[p] ?? null);
    };
    try {
      await h.write(all, label);
    } catch (err) {
      markUnverified();
      return fail(err);
    }
    let now: (Stamp | null)[];
    try {
      now = await Promise.all(paths.map((p) => h.stat(p)));
    } catch (err) {
      markUnverified();
      return fail(err, notConfirmedNotice);
    }
    if (gen !== generation) return "discarded";
    paths.forEach((p, i) => {
      stamps.set(p, now[i] ?? null);
      unverified.delete(p);
    });
    unsaved = {};
    if (needsRetry(notice.value)) notice.value = null;
    if (h.canWrite) {
      const left = new Set(dirty.value);
      for (const p of paths) left.delete(p);
      dirty.value = left;
    }
    await derive(files.value, gen);
    return h.canWrite ? "saved" : "pending";
  }

  /**
   * change queues a save of the changes make computes from the files as
   * they stand once everything before it has run: core's edit, core's fix,
   * or texts given outright. A null change deletes the file.
   */
  function change(
    make: (f: Files) => Promise<Record<string, string | null>>,
    onChange?: (c: FileChange) => void,
  ): Promise<EditOutcome> {
    const h = host.value;
    if (!h) return Promise.reject(new Error("No project is open; open one, then edit it."));
    const gen = generation;
    const label = saveLabel("Edit");
    return serial(async () => {
      if (gen !== generation) return "discarded";
      const was = files.value;
      const changes = await make(was);
      if (gen !== generation) return "discarded";
      const before: Record<string, string | null> = {};
      for (const path of Object.keys(changes)) before[path] = Object.hasOwn(was, path) ? (was[path] as string) : null;
      batch(() => {
        const merged = { ...files.value, ...changes };
        files.value = Object.freeze(
          Object.fromEntries(Object.entries(merged).filter((e): e is [string, string] => e[1] !== null)),
        );
        dirty.value = new Set([...dirty.value, ...Object.keys(changes)]);
      });
      const outcome = await save(h, gen, changes, label);
      // A failed save left the texts in memory (change put them there before
      // saving), unsaved, for retrySave or download: the change has happened
      // as far as what the app holds goes, so its listener hears it too, or
      // a later successful save would persist texts no history describes.
      // Reloaded and discarded left memory as it was, or replaced it.
      if (onChange && (outcome === "saved" || outcome === "pending" || outcome === "failed")) onChange({ before, after: { ...changes } });
      return outcome;
    });
  }

  /**
   * applyEdit runs ops through core and saves the files they change, with
   * the generated pages they make stale (so a save never leaves lint errors
   * the person did not cause), after any save in progress. onChange hears what changed once it is saved (or
   * kept for download), or when the save failed and left it in memory,
   * unsaved; not when nothing changed in memory (core refused, another
   * project opened, a file changed on disk and was reloaded).
   */
  function applyEdit(ops: EditOp[], onChange?: (c: FileChange) => void): Promise<EditOutcome> {
    const withPages: EditOp[] = [...ops, { op: "generate" }];
    return change(async (f) => {
      const result = await (core.editValidated ? core.editValidated(f, withPages) : editWithoutNewWidgetErrors(core, f, withPages));
      return editChanges(result);
    }, onChange);
  }

  /** Link an owned widget's declared tokens through the serialized save/undo transaction. Core refusals retain their cause. */
  function applyLinkWidget(widget: string, onChange?: (c: FileChange) => void): Promise<EditOutcome> {
    return change(async (files) => (await core.linkWidget(files, widget)).files, onChange);
  }

  /**
   * applyChanges saves texts as given, after any save in progress: the
   * Source tab's way to mend a file core cannot parse, and so cannot edit,
   * and undo's way to write back texts core made. Given expected (each
   * path's text, null for absent), it writes only if the files hold exactly
   * that when its turn in the queue comes, and otherwise rejects with
   * FilesChanged, writing nothing: a change queued behind it may have
   * changed them since it was asked for.
   */
  function applyChanges(
    changes: Record<string, string | null>,
    onChange?: (c: FileChange) => void,
    expected?: Record<string, string | null>,
  ): Promise<EditOutcome> {
    return change((f) => {
      if (expected && !Object.entries(expected).every(([p, text]) => (Object.hasOwn(f, p) ? f[p] : null) === text)) {
        return Promise.reject(new FilesChanged("the files changed since that change was asked for, so nothing was written."));
      }
      return Promise.resolve(changes);
    }, onChange);
  }

  /** isGenerated reports whether path is a page core makes from the open project's other files. */
  const isGenerated = (path: string): boolean => isGeneratedIn(path, host.peek()?.content ?? DEFAULT_CONTENT);

  /**
   * applyStep takes one step of the undo history back (undo) or makes it
   * again (redo), after any save in progress. It writes only if each file
   * the step touches still holds what the step left there, and otherwise
   * rejects with FilesChanged, naming the file, and writes nothing. Pages
   * core generates are not held to that, and are generated from the files as
   * the step leaves them: a file it does not touch may have changed since,
   * and its pages with it. When core cannot, onUnmade hears why.
   */
  function applyStep(
    dir: Direction,
    step: { before: Texts; after: Texts },
    onChange?: (c: FileChange) => void,
    onUnmade?: (cause: string) => void,
  ): Promise<EditOutcome> {
    return change(async (f) => {
      const path = blockedBy(dir, step, f, isGenerated);
      if (path !== null) throw new FilesChanged(`${path} changed since that change was made, so nothing was written.`, path);
      const { from, to } = sides(dir, step);
      const sources = Object.fromEntries(Object.entries(to).filter(([p]) => !isGenerated(p)));
      const count = Object.keys(sources).length;
      const isAsLeft = Object.keys(to).every((p) => textIn(f, p) === from[p]);
      // A step of pages alone is taken back as it was, since making them again would undo nothing; one that touched none leaves them be.
      if (isAsLeft && (count === 0 || count === Object.keys(to).length)) return { ...to };
      return withPages(f, isAsLeft ? to : sources, sources, onUnmade);
    }, onChange);
  }

  /** withPages is written, with the pages core makes from f once it holds that, and without those that makes obsolete; when core can't, it is sources, the part of written that is no page, and onUnmade hears why. */
  async function withPages(f: Files, written: Texts, sources: Texts, onUnmade?: (cause: string) => void): Promise<Record<string, string | null>> {
    // Such a host takes back exactly what was written, pages and all, and its core answers of its own read, not of next.
    if (host.peek()?.writesOnlyCoreChanges) return { ...written };
    const next = Object.fromEntries(Object.entries({ ...f, ...written }).filter((e): e is [string, string] => e[1] !== null));
    try {
      // Not a generate edit, which makes no page of a project with load errors, and does not say so.
      const pages = changedOnly(next, await core.generate(next));
      return { ...written, ...pages, ...(await madeObsolete(f, next)) };
    } catch (err) {
      onUnmade?.(err instanceof Error && err.message ? err.message : String(err));
      return { ...sources };
    }
  }

  /** madeObsolete deletes the generated pages core no longer makes from next, but did from f: one obsolete before is not this change's to delete. */
  async function madeObsolete(f: Files, next: Files): Promise<Record<string, null>> {
    const { remove } = await core.fix(next);
    if (remove.length === 0) return {};
    // Of files with load errors core can't say what was obsolete; it only ever names pages of its own.
    const before = await core.fix(f).then((r) => r.remove, (): string[] => []);
    return Object.fromEntries(remove.filter((p) => !before.includes(p)).map((p) => [p, null]));
  }

  /** applyRestore gives files the older texts History or git has of them, as one change, and makes the generated pages again; the notice says when it can't. It rejects, writing nothing, when a file no longer holds its text of shown (checkShown). */
  async function applyRestore(texts: Files, shown: Files, onChange?: (c: FileChange) => void): Promise<EditOutcome> {
    let unmade: string | null = null;
    const outcome = await change(async (f) => {
      checkShown(f, shown, texts);
      return withPages(f, texts, texts, (cause) => { unmade = cause; });
    }, onChange);
    if (unmade !== null && (outcome === "saved" || outcome === "pending")) notice.value = `Restored. ${unmadeNotice(unmade)}`;
    return outcome;
  }

  /** newErrors is what lint would report as errors with texts in place, and doesn't now: the generated pages aside, which a restore makes again. */
  async function newErrors(texts: Files): Promise<string[]> {
    const said = (r: LintResult) => r.diagnostics.filter((d) => d.severity === "error" && !isGenerated(d.file)).map((d) => `${d.file}: ${d.message}`);
    const [now, then] = await Promise.all([core.lint(files.value), core.lint({ ...files.value, ...texts })]);
    const known = new Set(said(now));
    return [...new Set(said(then))].filter((problem) => !known.has(problem));
  }

  /** applyFix formats the sources and regenerates the generated pages (core.fix), as one change; onChange hears it as applyEdit's does. */
  function applyFix(onChange?: (c: FileChange) => void): Promise<EditOutcome> {
    return change(async (f) => {
      const fixed = await core.fix(f);
      const changes: Record<string, string | null> = { ...fixed.write };
      for (const path of fixed.remove) changes[path] = null;
      return changes;
    }, onChange);
  }

  /** changedOnly is the texts of written that differ from what f holds. */
  function changedOnly(f: Files, written: Record<string, string>): Record<string, string | null> {
    return Object.fromEntries(Object.entries(written).filter(([p, text]) => f[p] !== text));
  }

  /** applyFormat rewrites the sources in canonical form (core.format, `starboard fmt`), as one change. */
  function applyFormat(onChange?: (c: FileChange) => void): Promise<EditOutcome> {
    return change(async (f) => changedOnly(f, await core.format(f)), onChange);
  }

  /** applyGenerate writes the generated pages that differ from the sources (core.generate, `starboard generate`), as one change. */
  function applyGenerate(onChange?: (c: FileChange) => void): Promise<EditOutcome> {
    return change(async (f) => changedOnly(f, await core.generate(f)), onChange);
  }

  /** retrySave writes the changes a failed save kept. */
  function retrySave(): Promise<EditOutcome> {
    const h = host.value;
    if (!h) return Promise.reject(new Error("No project is open; open one, then edit it."));
    const gen = generation;
    return serial(() => (gen !== generation ? Promise.resolve<EditOutcome>("discarded") : save(h, gen, {}, "Save Again")));
  }

  /**
   * checkDisk stats every file read (on window focus, say) and reloads if
   * any changed, after any save in progress. It reports whether it
   * reloaded, and never rejects: a failure becomes the notice.
   */
  function checkDisk(): Promise<boolean> {
    const queued = generation;
    return serial(async () => {
      const h = host.value;
      const gen = generation;
      // Nothing to check when the host was read afresh since this was asked
      // for, or an open is reading one now.
      if (!h || gen !== queued || opening !== null) return false;
      try {
        const changed = await changedOnDisk(h, [...new Set([...stamps.keys(), ...unverified.keys()])], gen);
        if (!changed || gen !== generation) return false;
        await reloadNow();
        return true;
      } catch (err) {
        if (gen === generation) notice.value = checkFailedNotice(err);
        return false;
      }
    });
  }

  /**
   * Serialize a native operation with saves. expected is the exact current files
   * snapshot. Mutating operations reload even after failure or cancellation;
   * queued edits based on the older snapshot are discarded.
   */
  function runExternal<T>(expected: Files, mutates: boolean, operation: (host: Host) => Promise<T>): Promise<ExternalOutcome<T>> {
    const gen = generation;
    return serial(async (): Promise<ExternalOutcome<T>> => {
      if (gen !== generation) return { kind: "discarded" };
      const h = host.value;
      if (!h || opening !== null || dirty.value.size || files.value !== expected) {
        return { kind: "refused", message: "Save or download pending changes, finish opening the project, then retry." };
      }
      let result: { ok: true; value: T } | { ok: false; cause: unknown };
      try { result = { ok: true, value: await operation(h) }; }
      catch (cause) { result = { ok: false, cause }; }
      if (gen !== generation || host.value !== h) return { kind: "discarded" };
      if (mutates) {
        const refresh = ++generation;
        try {
          await load(h, refresh);
          if (refresh !== generation || host.value !== h) return { kind: "discarded" };
        } catch (cause) {
          if (refresh !== generation || host.value !== h) return { kind: "discarded" };
          return result.ok ? { kind: "reload-failed", value: result.value, cause } : { kind: "failed", cause: result.cause, reloadCause: cause };
        } finally {
          // Edits queued while refresh awaits can still hold the old snapshot.
          if (refresh === generation && host.value === h) generation++;
        }
      }
      return result.ok ? { kind: "completed", value: result.value } : { kind: "failed", cause: result.cause };
    });
  }

  /** markDownloaded clears dirty once a view-only host's changes are downloaded. */
  function markDownloaded(): void {
    dirty.value = new Set();
  }

  function close(): void {
    generation++;
    opening = null;
    stamps = new Map();
    loaded = new Set();
    unverified = new Map();
    unsaved = {};
    batch(() => {
      projectSession.value++;
      host.value = null;
      files.value = Object.freeze({});
      model.value = null;
      modelHost.value = null;
      lint.value = null;
      dirty.value = new Set();
      selection.value = {};
      notice.value = null;
    });
  }

  return {
    host,
    files,
    model,
    currentModel,
    lint,
    dirty,
    selection,
    notice,
    reads,
    projectSession: projectSession as ReadonlySignal<number>,
    open,
    reload,
    applyEdit,
    applyLinkWidget,
    applyChanges,
    applyStep,
    isGenerated,
    applyRestore,
    newErrors,
    applyFix,
    applyFormat,
    applyGenerate,
    retrySave,
    checkDisk,
    runExternal,
    markDownloaded,
    close,
  };
}

export type AppState = ReturnType<typeof createState>;
