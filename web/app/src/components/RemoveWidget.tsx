// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { useEffect, useRef, useState } from "preact/hooks";
import { dryEdit } from "../core.ts";
import { route } from "../router.ts";
import { returnToScreens, saveStatus, widgetReturnScreen, words } from "../screens/editor.ts";
import { edit } from "../screens/history.ts";
import { widgetRemovalProblem } from "../screens/widget-removal.ts";
import { app } from "../store.ts";

/** Confirm removal of a local, unreferenced definition through validated history. */
export function RemoveWidget({ id }: { id: string }) {
  const model = app.model.value;
  const blocked = model ? widgetRemovalProblem(model, id) : "The project is unavailable. Reopen it and choose a definition.";
  const host = app.host.value;
  const project = app.reads.value;
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const sequence = useRef(0);
  const [problem, setProblem] = useState<string>();
  const [isSaving, setSaving] = useState(false);
  useEffect(() => {
    sequence.current++;
    dialog.current?.close();
    setSaving(false);
    return () => { sequence.current++; };
  }, [id, host, project]);
  const show = () => {
    sequence.current++;
    const model = app.model.peek();
    setProblem(model ? widgetRemovalProblem(model, id) : "The project is unavailable. Reopen it and choose a definition.");
    dialog.current?.showModal();
  };
  const remove = async () => {
    if (isSaving) return;
    const model = app.model.peek();
    if (!model) return;
    const refusal = widgetRemovalProblem(model, id);
    if (refusal) { setProblem(refusal); return; }
    const request = ++sequence.current;
    const files = app.files.peek();
    const current = () => sequence.current === request && app.reads.peek() === project && app.host.peek() === host;
    const screen = widgetReturnScreen();
    const after = screen ? { screen } : {};
    const ops = [{ op: "removeWidget" as const, widget: id }];
    setSaving(true);
    setProblem(undefined);
    try {
      await dryEdit(files, ops);
      if (!current()) return;
      if (files !== app.files.peek()) {
        setProblem("The source changed while validating removal. Cancel and inspect the definition again.");
        return;
      }
      const outcome = await edit(ops, { before: { widget: id }, after,
        beforeRoute: { name: "widgets", widget: id },
        afterRoute: screen ? { name: "screens", screen } : { name: "screens" },
      });
      const location = route.peek();
      if (app.reads.peek() !== project || app.host.peek() !== host || location.name !== "widgets" || location.widget !== id) return;
      if (outcome !== "saved" && outcome !== "pending") {
        if (current()) setProblem(saveStatus.peek() ?? words(outcome));
        return;
      }
      app.selection.value = after;
      returnToScreens();
    } catch (error) {
      if (current()) setProblem(`Widget not removed: ${error instanceof Error ? error.message : String(error)}. Check the named source and retry.`);
    } finally {
      if (current()) setSaving(false);
    }
  };
  return <>
    <button type="button" class="button button--small" ref={opener} onClick={show}>Remove definition</button>
    <dialog class="dialog" ref={dialog} aria-labelledby="remove-widget-title"
      onCancel={event => { if (isSaving) event.preventDefault(); else sequence.current++; }}
      onClose={() => { sequence.current++; opener.current?.focus(); }}>
      <form class="dialog__form" onSubmit={event => { event.preventDefault(); void remove(); }}>
        <h2 class="dialog__title" id="remove-widget-title">Remove {id}?</h2>
        <p>Remove this shared definition? You can undo this change.</p>
        {problem ? <p class="dialog__problem" role="alert">{problem}</p> : null}
        <div class="dialog__actions">
          <button type="button" class="button button--small" disabled={isSaving} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="submit" class="button button--primary button--small" disabled={isSaving || !!blocked}>{isSaving ? "Removing…" : "Remove definition"}</button>
        </div>
      </form>
    </dialog>
  </>;
}
