// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { useEffect, useRef, useState } from "preact/hooks";
import { InSidebar } from "./Slots.tsx";
import { app, hasPendingChanges, canCreateProject, newProjectOpen, opening, projectCreation } from "../store.ts";

/** The app-specific start action; the shared Open and shell files stay identical. */
export function NewProjectStartAction() {
  if (!canCreateProject()) return null;
  return (
    <InSidebar>
      <section class="new-project-start" aria-label="Create a project">
        <button type="button" class="button button--small" disabled={opening.value || projectCreation.busy.value || hasPendingChanges.value} onClick={() => { newProjectOpen.value = true; }}>
          New Project…
        </button>
        <small class="field__hint">Choose an empty folder for a starter project.</small>
      </section>
    </InSidebar>
  );
}

/** New Project uses the native dialog focus trap and the same fields as authoring. */
export function NewProject() {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const from = useRef<HTMLElement | null>(null);
  const shownSession = useRef(0);
  const [platforms, setPlatforms] = useState("web");
  const requested = newProjectOpen.value;
  const busy = projectCreation.busy.value;
  const problem = projectCreation.problem.value;
  const session = app.projectSession.value;

  useEffect(() => {
    if (!requested) return;
    newProjectOpen.value = false;
    if (!canCreateProject() || busy || dialog.current?.open) return;
    from.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    shownSession.current = app.projectSession.value;
    setPlatforms("web");
    projectCreation.clearProblem();
    dialog.current?.showModal();
    field.current?.focus();
  }, [requested]);

  useEffect(() => {
    if (!busy && session !== shownSession.current) dialog.current?.close();
  }, [busy, session]);

  const submit = async (event: Event) => {
    event.preventDefault();
    const selected = platforms.trim().split(/[,\s]+/).filter(Boolean);
    const outcome = await projectCreation.run(selected);
    if (!dialog.current?.open) return;
    if (outcome === "created" || outcome === "discarded") dialog.current.close();
    else if (projectCreation.problem.value?.startsWith("Each platform")) field.current?.focus();
    else choose.current?.focus();
  };

  return (
    <dialog class="dialog" ref={dialog} aria-labelledby="new-project-title"
      onCancel={(event) => { if (busy) event.preventDefault(); }}
      onClose={() => {
        const fallback = document.querySelector<HTMLElement>(".project-menu > .toolbar__title");
        (from.current?.isConnected && from.current.getClientRects().length > 0 ? from.current : fallback)?.focus();
      }}>
      <form class="dialog__form" onSubmit={(event) => void submit(event)} aria-busy={busy ? "true" : undefined} noValidate>
        <h2 class="dialog__title" id="new-project-title">New project</h2>
        <p>Choose an empty folder for the starter project.</p>
        <label class="field">
          <span id="new-project-platforms-label">Platforms</span>
          <input ref={field} type="text" value={platforms} disabled={busy} autocomplete="off" spellcheck={false}
            aria-labelledby="new-project-platforms-label" aria-describedby="new-project-platforms-hint" aria-invalid={problem?.startsWith("Each platform") ? "true" : undefined}
            onInput={(event) => { setPlatforms(event.currentTarget.value); projectCreation.clearProblem(); }} />
          <small class="field__hint" id="new-project-platforms-hint">
            web, ios, android or custom lower-case names, separated by commas. Leave blank to choose platforms later.
          </small>
        </label>
        {problem ? <p class="dialog__problem" role="alert">{problem}</p> : null}
        <div class="dialog__actions">
          <button type="button" class="button button--small" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
          <button ref={choose} type="submit" class="button button--primary button--small" disabled={busy}>
            {busy ? "Creating Project…" : "Choose Empty Folder…"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
