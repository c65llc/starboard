// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The app's single state and the actions the Open screen and the header
// take. Every project is opened here, so each path records Recent's summary
// and reports a failure the same way.

import type { NativeMenu } from "./menu-commands.ts";
import { computed, effect, signal } from "@preact/signals";
import type { Files } from "@c65llc/starboard-core";

import { getCore } from "./core.ts";
import { demoFiles, fetchDemo, holdsDemo } from "./demo.ts";
import { canOpenInPlace, createProjectFolder, FsAccessHost, openFolder, reconnect, summaryRecorder } from "./host/fsaccess.ts";
import type { RecentEntry } from "./host/fsaccess.ts";
import type { CliSetup, Host, NativeOpener, ScopeFn } from "./host/host.ts";
import { createMemoryHost } from "./host/memory.ts";
import { fromDirectoryInput, fromDrop, ReadonlyHost } from "./host/readonly.ts";
import { arrivalFor } from "./arrival.ts";
import { navigate, replaceRoute, route } from "./router.ts";
import { createState } from "./state.ts";
import { createProjectCreation } from "./project-creation.ts";

export const app = createState(getCore());

// Editor-local drafts have not reached the application's file/save queue yet.
const pendingDrafts = signal<ReadonlyMap<import("@preact/signals").ReadonlySignal<boolean>, string | undefined>>(new Map());
const hasEditorDraft = computed(() => [...pendingDrafts.value.keys()].some(draft => draft.value));
/** Include drafts retained after a rejected editor save in destructive-action guards. */
export const hasPendingChanges = computed(() => app.dirty.value.size > 0 || hasEditorDraft.value);
/** Whether an editor holds unsaved text of the file at path, which it would save over whatever is written there. */
export const hasDraftOf = (path: string): boolean => [...pendingDrafts.peek()].some(([draft, of]) => of === path && draft.peek());
/** Register a mounted editor's draft, and the file it is of when it saves over the whole of one; release it when that editor unmounts. */
export function registerPendingDraft(draft: import("@preact/signals").ReadonlySignal<boolean>, path?: string): () => void {
  pendingDrafts.value = new Map([...pendingDrafts.value, [draft, path]]);
  return () => { const next = new Map(pendingDrafts.value); next.delete(draft); pendingDrafts.value = next; };
}

/** What went wrong opening a project, in words the user can act on; null when nothing did. */
export const openError = signal<string | null>(null);
/** A project is being opened. */
export const opening = signal(false);
// A picker is an open intent before it has a host for state's own session.
const openIntent = signal(0);
/** Current project ownership, including a pending folder picker. */
export const currentProjectIntent = () => app.projectSession.value + openIntent.value;
export const newProjectOpen = signal(false);

const scope: ScopeFn = (files) => getCore().scope(files);

/**
 * The desktop app's own ways to open a project (its folder dialog, its
 * recent list, the folder it was started with), which src/desktop.tsx
 * installs; null in the browser, where Open offers the browser's.
 */
export const nativeOpener = signal<NativeOpener | null>(null);


/** Whether this shell can create a real folder; editor panels never can. */
export function canCreateProject(): boolean {
  const host = app.host.value;
  if (host?.kind === "vscode") return false;
  const native = nativeOpener.value;
  if (native || host?.kind === "tauri") return typeof native?.createProject === "function";
  return canOpenInPlace();
}

/** App-owned creation, with real core plans and current project-intent guards. */
export const projectCreation = createProjectCreation({
  context: () => ({
    session: app.projectSession.value + openIntent.value,
    canCreate: canCreateProject() && !opening.value,
    hasPendingChanges: hasPendingChanges.value,
  }),
  create: async (platforms, current) => {
    const plan = async () => {
      const files = await getCore().init(platforms);
      if (!current()) throw new DOMException("Project creation was superseded.", "AbortError");
      return files;
    };
    const native = nativeOpener.value;
    if (native?.createProject) {
      try {
        const files = await plan();
        const host = await native.createProject(files);
        return host && { host, warning: null };
      } finally {
        nativeRecentsChanged.value++;
      }
    }
    // createProjectFolder invokes the picker synchronously before awaiting plan.
    return createProjectFolder({ scope, plan });
  },
  open: (host) => {
    opening.value = true;
    const pending = app.open(host);
    const session = app.projectSession.value;
    return pending.then(() => {
      const shown = app.projectSession.value === session && app.host.value === host;
      if (shown) navigate({ name: "gallery" });
      return shown;
    }).finally(() => { opening.value = false; });
  },
  notice: (message) => { app.notice.value = message; },
});

/** openWith opens the host make gives; make gives null when the user cancelled, which is no error. */
async function openWith(make: () => Promise<Host | null>): Promise<void> {
  if (opening.value) return;
  const intent = ++openIntent.value;
  // With no project open, the address is what the reader followed here to see.
  const wanted = app.host.value === null ? route.value : { name: "open" as const };
  let ownedSession = app.projectSession.value;
  const current = () => intent === openIntent.value && ownedSession === app.projectSession.value;
  opening.value = true;
  openError.value = null;
  try {
    const host = await make();
    if (!host || !current()) return;
    const pending = app.open(host);
    ownedSession = app.projectSession.value;
    await pending;
    if (!current() || app.host.value !== host) return;
    const { to, notice } = arrivalFor(wanted, app.model.value);
    if (to === wanted) replaceRoute(to);
    else navigate(to);
    if (notice) app.notice.value = notice;
  } catch (err) {
    if (current() && !(err instanceof DOMException && err.name === "AbortError")) openError.value = describe(err);
  } finally {
    if (intent === openIntent.value) opening.value = false;
  }
}

function describe(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return `Starboard could not open the project (${String(err)}). Try again, or choose another folder.`;
}

export const openExample = () =>
  openWith(async () => {
    const { exampleFiles, EXAMPLE_NAME } = await import("./example.ts");
    return createMemoryHost(exampleFiles, { name: EXAMPLE_NAME, scope });
  });

/**
 * openDemo opens one of uijig.com's example projects in memory (src/demo.ts),
 * for /app/?demo=<name>. A route in the address, such as #/screens/<id>, is
 * where the reader lands (openWith); without one, the Gallery.
 */
export async function openDemo(name: string): Promise<void> {
  await openWith(async () => {
    const demo = await fetchDemo(name);
    return holdsDemo(createMemoryHost(demoFiles(demo), { name: demo.name, scope }), name);
  });
}

/** openMemory opens files held in memory: the e2e hook's way in (src/e2e-hook.ts). */
export const openMemory = (files: Files, name: string) => openWith(() => Promise.resolve(createMemoryHost(files, { name, scope })));

export const openInPlace = () => openWith(() => openFolder({ scope }));

export const openRecent = (entry: RecentEntry) => openWith(() => reconnect(entry, { scope }));

export const openViewOnly = (files: FileList) => openWith(() => fromDirectoryInput(files, { scope }));

export const openDropped = (items: DataTransferItemList) => openWith(() => fromDrop(items, { scope }));

/** native is the installed NativeOpener; the desktop actions below are offered only when there is one. */
function native(): NativeOpener {
  const opener = nativeOpener.value;
  if (!opener) throw new Error("This is not the desktop app, so it has no folder dialog of its own.");
  return opener;
}

/**
 * Counts each open the desktop app's own ways made, or tried: opening moves
 * a project to the top of its recent list, and one that has moved or gone
 * leaves it, so Open reads the list again whenever this moves, whether the
 * open came from its buttons or the app's menu.
 */
export const nativeRecentsChanged = signal(0);

/** nativeMenu is the desktop app's menu bar, which shows the page's commands; null elsewhere. */
export const nativeMenu = signal<NativeMenu | null>(null);

/** cliSetup is the desktop app's offer of its command line tool; null elsewhere. */
export const cliSetup = signal<CliSetup | null>(null);

function deferNativeOpenForDraft(): boolean {
  if (!hasEditorDraft.peek()) return false;
  app.notice.value = "Save or discard the current editor draft before opening another project.";
  return true;
}

/** openNative opens through the desktop app, then says its recent list may have changed. */
async function openNative(make: () => Promise<Host | null>): Promise<void> {
  if (deferNativeOpenForDraft()) return;
  await openWith(async () => {
    const host = await make();
    return host && !deferNativeOpenForDraft() ? host : null;
  }).finally(() => { nativeRecentsChanged.value++; });
}

/** openNativeFolder opens a folder the desktop app's own dialog picks. */
export const openNativeFolder = () => openNative(() => native().pick());

/** openNativeRecent reopens one of the desktop app's recent projects, by the path its list gave. */
export const openNativeRecent = (path: string) => openNative(() => native().reopen(path));

/**
 * fromMenu makes a desktop open the app's menu asks for. Open shows a failed
 * open's reason (openError) only when no project is open; with one open the
 * app keeps showing it, so the reason becomes the notice, and the open
 * project stays as it was.
 */
export const fromMenu =
  <A extends unknown[]>(open: (...args: A) => Promise<void>) =>
  async (...args: A): Promise<void> => {
    await open(...args);
    if (app.host.value && openError.value) {
      app.notice.value = openError.value;
      openError.value = null;
    }
  };

/** openNativeArg opens the folder the desktop app was started with, if any. */
export const openNativeArg = () => openNative(() => native().arg());

/**
 * downloadChanges saves a view-only host's pending changes as a download
 * and says where they go: one file by its base name, so the notice names
 * its project-relative path; several, or any deletion, as a zip. With
 * nothing pending it gives the last download again (until the next edit),
 * since the browser may have blocked or lost it.
 */
export function downloadChanges(): void {
  const host = app.host.value;
  if (!(host instanceof ReadonlyHost)) return;
  const only = host.downloadPath();
  const { deleted } = host.downloadSummary();
  const name = host.downloadName();
  const url = URL.createObjectURL(host.downloadPending());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.hidden = true;
  // The link is put in the document for the click, which some browsers
  // need, and the URL outlives the click, as a browser may read the blob
  // after click returns.
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  host.clearPending();
  app.markDownloaded();
  app.notice.value =
    only !== null
      ? `Downloaded ${name}. Save as ${only} in your project.`
      : `Downloaded ${name}. Unzip ${name} into ${host.name}` +
        (deleted.length > 0 ? ", then delete the files .starboard-deleted.txt lists, and that list too." : ".");
}

// Recent shows each folder's counts as of its last lint. Most lints leave
// them as they were; summaryRecorder writes only a change, in order, and
// counts it as written once IndexedDB has it.
const recordSummary = summaryRecorder();
effect(() => {
  const host = app.host.value;
  const lint = app.lint.value;
  const model = app.model.value;
  if (!(host instanceof FsAccessHost) || !lint || !model) return;
  void recordSummary(host.recentId, {
    screens: model.screens.length,
    flows: model.flows.length,
    errors: lint.errors,
    warnings: lint.warnings,
  });
});
