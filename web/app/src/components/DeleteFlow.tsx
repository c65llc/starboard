// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Delete flow…: the flow's Markdown is a file a person wrote, so it is
// deleted only when git can give it back. Where git's index shows that it
// can't (the file was never added, or changed since), the dialog says to
// commit first; where the index can't be read, it asks the person to check.

import { useRef, useState } from "preact/hooks";
import type { Flow } from "@c65llc/starboard-core";

import type { FlowSession } from "../flows/session.ts";
import { gitSaved } from "../git-saved.ts";
import type { GitSaved } from "../git-saved.ts";
import { navigate } from "../router.ts";
import { saveStatus, words } from "../screens/editor.ts";
import { edit } from "../screens/history.ts";
import { app } from "../store.ts";

/** deletedNotice says a flow is gone; Toasts gives it an Undo button. */
export const deletedNotice = (id: string): string => `Deleted the flow ${id}.`;

/** said is what the dialog says of the file, for what git holds of it. */
export function said(saved: GitSaved, file: string): string {
  if (saved === "saved") return `Git has ${file} as it is now, so you can get it back from there at any time.`;
  if (saved === "untracked") return `Git doesn't have ${file} yet, so deleting it would lose it. Commit it, then check again.`;
  if (saved === "changed") return `${file} has changes git doesn't have yet, so deleting it would lose them. Commit it, then check again.`;
  return `Starboard can't tell from here whether git has ${file}. Check that it is committed first: once you close the project, git is the only way to get it back.`;
}

export function DeleteFlow({ flow, session }: { flow: Flow; session: FlowSession }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  /** Counts the checks, so a slow one never answers for a later one, or for a closed dialog. */
  const sequence = useRef(0);
  const [saved, setSaved] = useState<GitSaved | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isDeleting, setDeleting] = useState(false);
  const isRefused = saved === "changed" || saved === "untracked";

  /** check asks git about the file as it is on disk, with what was typed saved first. */
  const check = async (): Promise<GitSaved | null> => {
    const request = ++sequence.current;
    setSaved(null);
    setProblem(null);
    if (session.dirty.peek()) await session.save();
    const host = app.host.peek();
    const text = app.files.peek()[flow.file];
    const answer = host && text !== undefined ? await gitSaved(host, flow.file, text) : "unknown";
    if (sequence.current !== request) return null;
    setSaved(answer);
    return answer;
  };

  const show = () => {
    dialog.current?.showModal();
    void check();
  };

  const remove = async () => {
    if (isDeleting) return;
    setDeleting(true);
    // Again, as a commit, or an edit elsewhere, may have come since.
    const answer = await check();
    if (answer === null || answer === "changed" || answer === "untracked") {
      setDeleting(false);
      return;
    }
    const outcome = await edit([{ op: "removeFlow", flow: flow.id }], {
      beforeRoute: { name: "flowEdit", flow: flow.id },
      afterRoute: { name: "flows" },
    });
    setDeleting(false);
    if (outcome !== "saved" && outcome !== "pending") {
      setProblem(saveStatus.peek() ?? words(outcome));
      return;
    }
    dialog.current?.close();
    app.notice.value = deletedNotice(flow.id);
    navigate({ name: "flows" });
  };

  return (
    <>
      <button type="button" class="button button--small" ref={opener} onClick={show}>
        Delete flow…
      </button>
      <dialog
        class="dialog"
        ref={dialog}
        aria-labelledby="delete-flow-title"
        onCancel={(event) => {
          if (isDeleting) event.preventDefault();
        }}
        onClose={() => {
          sequence.current++;
          opener.current?.focus();
        }}
      >
        <div class="dialog__form">
          <h2 class="dialog__title" id="delete-flow-title">
            Delete {flow.title || flow.id}?
          </h2>
          <p role="status">{saved === null ? "Checking that git has this flow…" : said(saved, flow.file)}</p>
          {isRefused ? null : <p>Undo brings it back while the project is open.</p>}
          {problem ? (
            <p class="dialog__problem" role="alert">
              {problem}
            </p>
          ) : null}
          <div class="dialog__actions">
            <button type="button" class="button button--small" disabled={isDeleting} onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            {isRefused ? (
              <button type="button" class="button button--primary button--small" disabled={isDeleting} onClick={() => void check()}>
                Check again
              </button>
            ) : (
              <button type="button" class="button button--primary button--small" disabled={isDeleting || saved === null} onClick={() => void remove()}>
                {isDeleting ? "Deleting…" : "Delete flow"}
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
