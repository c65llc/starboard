// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { useEffect, useRef, useState } from "preact/hooks";
import type { EditOp } from "@c65llc/starboard-core";

import { dryEdit, getCore } from "../core.ts";
import { route } from "../router.ts";
import { openWidgetDefinition, saveStatus, words } from "../screens/editor.ts";
import { edit } from "../screens/history.ts";
import { plainProblem } from "../screens/plain-problem.ts";
import { sameTarget, targetSelection } from "../screens/target.ts";
import { idFrom } from "../screens/naming.ts";
import { app } from "../store.ts";
import { wireframeTheme } from "../state/theme.ts";

/** Create a shared definition through the same validated transaction as its editor. */
export function NewWidget() {
  const model = app.model.value;
  const project = app.reads.value;
  const host = app.host.value;
  const previousHost = useRef(host);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const sequence = useRef(0);
  const [draft, setDraft] = useState({ id: "", title: "", purpose: "" });
  const [problem, setProblem] = useState<string>();
  const [preview, setPreview] = useState<{ id: string; src: string }>();
  const [isPreviewing, setPreviewing] = useState(false);
  const [isSaving, setSaving] = useState(false);

  useEffect(() => {
    sequence.current++;
    if (previousHost.current !== host) dialog.current?.close();
    else if (dialog.current?.open) setProblem("The source changed. Preview again before creating this widget.");
    previousHost.current = host;
    setSaving(false);
    setPreviewing(false);
    setPreview(undefined);
    return () => { sequence.current++; };
  }, [host, project]);

  const change = (key: keyof typeof draft, value: string) => {
    sequence.current++;
    setDraft(previous => ({ ...previous, [key]: value }));
    setProblem(undefined);
    setPreview(undefined);
    setPreviewing(false);
  };
  const show = () => {
    sequence.current++;
    setDraft({ id: "", title: "", purpose: "" });
    setProblem(undefined);
    setPreview(undefined);
    setPreviewing(false);
    dialog.current?.showModal();
    titleField.current?.focus();
  };
  const close = () => {
    sequence.current++;
    dialog.current?.close();
  };
  const perform = async (create: boolean) => {
    if (isSaving || isPreviewing || !model) return;
    const title = draft.title.trim();
    // The ID follows the title until it is typed over.
    const id = draft.id.trim() || idFrom(title);
    if (!id || !title) {
      setProblem(!title ? "Enter a title for the widget." : "Enter a widget ID, such as note-row.");
      return;
    }
    if (!model.kinds.includes("row") || !model.kinds.includes("text")) {
      setProblem("The starter needs row and text region kinds. Enable them in starboard.yaml, then reopen New widget.");
      return;
    }
    const request = ++sequence.current;
    const files = app.files.peek();
    const selected = app.selection.peek();
    const location = route.peek();
    const screen = location.name === "screens" ? location.screen ?? model.screens[0]?.id : undefined;
    const origin = location.name === "widgets" ? { widget: location.widget } : screen ? { screen } : undefined;
    const before = location.name === "screens" && screen === undefined ? {} : origin && !sameTarget(selected, origin) ? targetSelection(origin) : selected;
    const current = () => sequence.current === request && app.reads.peek() === project;
    const ops: EditOp[] = [{ op: "addWidget", widget: id, value: {
      id, title, ...(draft.purpose.trim() ? { purpose: draft.purpose.trim() } : {}),
      layout: [{ region: "content", kind: "row", children: [{ region: "text", kind: "text", label: title }] }],
    } }];
    if (create) setSaving(true);
    else setPreviewing(true);
    setProblem(undefined);
    try {
      if (!create) {
        const svg = await getCore().previewWidget(files, ops, id, wireframeTheme.theme.peek() ?? undefined);
        if (current() && files === app.files.peek()) setPreview({ id, src: `data:image/svg+xml,${encodeURIComponent(svg)}` });
        return;
      }
      await dryEdit(files, ops);
      if (!current()) return;
      if (files !== app.files.peek()) {
        setProblem("The source changed while validating this widget. Preview again before creating it.");
        return;
      }
      const outcome = await edit(ops, { before, after: { widget: id }, beforeRoute: location });
      if (!current()) return;
      if (outcome !== "saved" && outcome !== "pending") {
        setProblem(saveStatus.peek() ?? words(outcome));
        return;
      }
      close();
      app.selection.value = { widget: id };
      openWidgetDefinition(id);
    } catch (error) {
      if (current()) setProblem(`Widget not ${create ? "created" : "previewed"}: ${plainProblem(error instanceof Error ? error.message : String(error))}`);
    } finally {
      if (sequence.current === request || (create && app.reads.peek() === project)) {
        setSaving(false);
        setPreviewing(false);
      }
    }
  };

  if (!model) return null;
  return <>
    <button type="button" class="button button--small" ref={opener} onClick={show}>New widget</button>
    <dialog class="dialog" ref={dialog} aria-labelledby="new-widget-title"
      onCancel={event => { if (isSaving) event.preventDefault(); else sequence.current++; }}
      onClose={() => { sequence.current++; opener.current?.focus(); }}>
      <form class="dialog__form" onSubmit={event => { event.preventDefault(); void perform(true); }} noValidate>
        <h2 id="new-widget-title" class="dialog__title">New widget</h2>
          <label class="field"><span>Title</span><input ref={titleField} disabled={isSaving} autocomplete="off" value={draft.title} onInput={event => change("title", event.currentTarget.value)} /></label>
          <label class="field"><span id="new-widget-id-label">ID</span><input disabled={isSaving} aria-labelledby="new-widget-id-label" value={draft.id || idFrom(draft.title)} autocomplete="off" spellcheck={false}
            aria-describedby="new-widget-id-hint" onInput={event => change("id", event.currentTarget.value)} />
            <small id="new-widget-id-hint" class="field__hint">Follows the title. Screens name the widget by it.</small></label>
          <label class="field"><span>Purpose</span><input disabled={isSaving} value={draft.purpose} onInput={event => change("purpose", event.currentTarget.value)} /></label>
        {preview ? <img src={preview.src} alt={`Preview of widget ${preview.id}`} /> : null}
        {problem ? <p class="dialog__problem" role="alert">{problem}</p> : null}
        <div class="dialog__actions">
          <button type="button" class="button button--small" disabled={isSaving} onClick={close}>Cancel</button>
          <button type="button" class="button button--small" disabled={isSaving || isPreviewing} onClick={() => void perform(false)}>{isPreviewing ? "Previewing…" : "Preview"}</button>
          <button type="submit" class="button button--primary button--small" disabled={isSaving || isPreviewing}>{isSaving ? "Creating…" : "Create widget"}</button>
        </div>
      </form>
    </dialog>
  </>;
}
