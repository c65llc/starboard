// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { useEffect, useRef, useState } from "preact/hooks";
import { hasPendingChanges, opening } from "../store.ts";
import { projectCommandDialog, projectCommands } from "../project-commands.ts";
import { commandDialogActions } from "../project-command-dialog.ts";
import type { ProjectCommandDialogKind } from "../project-command-dialog.ts";
import type { ProjectAction } from "../host/project-commands.ts";

const agents = [["claude-code", "Claude Code"], ["cursor", "Cursor"], ["copilot", "Copilot"], ["codex", "Codex"], ["gemini", "Gemini"], ["aider", "Aider"]] as const;
const titles = { capture: "Capture Screens", base: "Base", skills: "Set Up Agent Skills" };

/** Native project operations in an app-owned, keyboard accessible dialog. */
export function ProjectCommands() {
  const dialog = useRef<HTMLDialogElement>(null);
  const from = useRef<HTMLElement | null>(null);
  const [kind, setKind] = useState<ProjectCommandDialogKind>("capture");
  const [commit, setCommit] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const requested = projectCommandDialog.value;
  const busy = projectCommands.busy.value;
  const output = projectCommands.result.value;
  const problem = projectCommands.problem.value;
  const blocked = busy || hasPendingChanges.value || opening.value;
  const actions = commandDialogActions(kind, commit, selected);
  useEffect(() => {
    if (requested === null) { if (dialog.current?.open && !busy) dialog.current.close(); return; }
    if (busy || dialog.current?.open) return;
    from.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    projectCommands.reset(); setKind(requested); setCommit(""); setSelected([]);
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [requested, busy]);
  useEffect(() => {
    if (dialog.current?.open && !busy) dialog.current.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [kind]);
  const run = (action: ProjectAction | undefined) => { if (action && !blocked) void projectCommands.run(action); };
  return (
    <dialog ref={dialog} class="dialog project-commands" aria-labelledby="project-command-title"
      onCancel={event => { if (busy) event.preventDefault(); }}
      onClose={() => {
        projectCommandDialog.value = null;
        const fallback = document.querySelector<HTMLElement>(".project-menu > .toolbar__title");
        (from.current?.isConnected && from.current.getClientRects().length > 0 ? from.current : fallback)?.focus();
      }}>
      <div class="dialog__form" aria-busy={busy ? "true" : undefined}>
        <h2 id="project-command-title" class="dialog__title">{titles[kind]}</h2>
        {kind === "capture" ? <>
          <p>Run this project's capture.command to capture its screens. This executes project code and may change files. The desktop app asks you to confirm the folder.</p>
          <button type="button" class="button button--primary button--small" disabled={blocked} onClick={() => run(actions.run)}>Capture Screens</button>
        </> : kind === "base" ? <>
          <p>Inspect the pinned base, fetch its Git cache, or vendor it into this project.</p>
          <div class="dialog__actions">
            <button type="button" class="button button--small" disabled={blocked} onClick={() => run({ kind: "base-status" })}>Status</button>
            <button type="button" class="button button--small" disabled={blocked} onClick={() => run({ kind: "base-fetch" })}>Fetch</button>
            <button type="button" class="button button--small" disabled={blocked} onClick={() => run({ kind: "base-vendor" })}>Vendor</button>
          </div>
          <label class="field"><span>Target commit</span><input value={commit} disabled={busy} autocomplete="off" spellcheck={false} onInput={event => setCommit(event.currentTarget.value)} aria-describedby="base-commit-hint" /></label>
          <small id="base-commit-hint" class="field__hint">Use a full 40-digit commit hash. Preview can fetch the Git cache; Apply updates project files.</small>
          <div class="dialog__actions">
            <button type="button" class="button button--small" disabled={blocked || !/^[0-9a-fA-F]{40}$/.test(commit.trim())} onClick={() => run(actions.preview)}>Preview Update</button>
            <button type="button" class="button button--primary button--small" disabled={blocked || !actions.apply || !projectCommands.canApply(actions.apply)} onClick={() => run(actions.apply)}>Apply Update</button>
          </div>
        </> : <>
          <p>Preview the managed skill files, then install them for selected agents. Leave all unchecked to detect agents already used by the project. Existing edited files are preserved or staged for review.</p>
          <fieldset disabled={busy}><legend>Agents</legend>{agents.map(([id, label]) => <label class="project-commands__agent" key={id}><input type="checkbox" checked={selected.includes(id)} onChange={event => setSelected(event.currentTarget.checked ? [...selected, id] : selected.filter(agent => agent !== id))} />{label}</label>)}</fieldset>
          <div class="dialog__actions">
            <button type="button" class="button button--small" disabled={blocked} onClick={() => run(actions.preview)}>Preview Installation</button>
            <button type="button" class="button button--primary button--small" disabled={blocked || !actions.apply || !projectCommands.canApply(actions.apply)} onClick={() => run(actions.apply)}>Install Skills</button>
          </div>
        </>}
        {hasPendingChanges.value ? <p role="alert">Save or download pending changes before running a command.</p> : null}
        {busy ? <p role="status">Running command…</p> : null}
        {problem ? <p class="dialog__problem" role="alert">{problem}</p> : null}
        {output ? <section aria-label="Command output">
          <p>{output.cancelled ? "Cancelled" : output.timedOut ? "Timed out" : output.success ? "Completed" : "Failed"}{output.code !== null ? " (exit " + output.code + ")" : ""}{output.truncated ? " · Output truncated" : ""}</p>
          <pre tabIndex={0} aria-label="Standard output">{output.stdout || "No standard output."}</pre>
          {output.stderr ? <pre tabIndex={0} aria-label="Diagnostics">{output.stderr}</pre> : null}
        </section> : null}
        <div class="dialog__actions">{busy ? <button type="button" class="button button--small" onClick={() => void projectCommands.cancel()}>Cancel Operation</button> : <button type="button" class="button button--small" onClick={() => dialog.current?.close()}>Close</button>}</div>
      </div>
    </dialog>
  );
}
