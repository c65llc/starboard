// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { effect, signal } from "@preact/signals";
import { app, currentProjectIntent, hasPendingChanges, opening } from "./store.ts";
import { createProjectCommandController } from "./project-command-controller.ts";
import type { ProjectCommandDialogKind } from "./project-command-dialog.ts";

/** The app-specific command form requested by either native or browser menus. */
export const projectCommandDialog = signal<ProjectCommandDialogKind | null>(null);
export const projectCommands = createProjectCommandController({
  context: () => ({ session: currentProjectIntent(), host: app.host.value, files: app.files.value, hasPendingChanges: hasPendingChanges.value, isOpening: opening.value }),
  execute: (snapshot, mutates, operation) => app.runExternal(snapshot, mutates, operation),
  notice: message => { app.notice.value = message; },
});
let intent: number | undefined;
const stop = effect(() => {
  const next = currentProjectIntent();
  if (intent !== undefined && intent !== next) { void projectCommands.cancel(); projectCommandDialog.value = null; }
  intent = next;
});
if (import.meta.hot) import.meta.hot.dispose(() => { stop(); projectCommands.dispose(); });
