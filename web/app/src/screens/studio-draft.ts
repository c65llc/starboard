// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { computed, signal } from "@preact/signals";
import type { Files, Model } from "@c65llc/starboard-core";

import { dryEdit, getCore } from "../core.ts";
import type { Host } from "../host/host.ts";
import { editChanges } from "../edits/validate.ts";
import { app, registerPendingDraft } from "../store.ts";
import { projectCommand } from "./history.ts";
import { opsLabel } from "./step-label.ts";
import { planDraftSave, stageProperty } from "./studio-draft-plan.ts";
import type { StudioProperty } from "./studio-draft-plan.ts";

interface Preview {
  writes: Files;
  files: Files;
  model: Model;
}

interface Draft {
  host: Host;
  original: Files;
  ops: StudioProperty[];
  /** ops before each change since, the last one last, for undoScreenDraft: changes to one property in a row are one. */
  past: StudioProperty[][];
  preview: Preview | null;
  phase: "checking" | "ready" | "error" | "saving";
  message: string | null;
  validation?: Promise<void>;
}

const pending = signal<Draft | null>(null);

/** A draft belongs to one opened host and never follows a newly opened project. */
export const screenDraft = computed(() => {
  const draft = pending.value;
  return draft?.host === app.host.value ? draft : null;
});

let registered = false;

/** Stage a property through the same validated core used for the existing editor. */
export async function stageScreenProperty(op: StudioProperty): Promise<void> {
  const host = app.host.value;
  const previous = screenDraft.value;
  if (!host || previous?.phase === "saving") return;
  if (!registered) {
    registerPendingDraft(computed(() => screenDraft.value !== null));
    registered = true;
  }
  const last = previous?.ops.at(-1);
  const isSame = last?.screen === op.screen && last.path === op.path && last.key === op.key;
  const past = isSame ? (previous?.past ?? []) : [...(previous?.past ?? []), previous?.ops ?? []];
  return stage(host, previous, stageProperty(previous?.ops ?? [], op), past);
}

/** undoScreenDraft takes back the draft's last change, or the whole draft when it is its only one; false when there is none to take back. */
export async function undoScreenDraft(): Promise<boolean> {
  const draft = screenDraft.value;
  const ops = draft?.past.at(-1);
  if (!draft || !ops || draft.phase === "saving") return false;
  if (ops.length === 0) pending.value = null;
  else await stage(draft.host, draft, ops, draft.past.slice(0, -1));
  return true;
}

/** stage makes ops the draft, and checks them. */
async function stage(host: Host, previous: Draft | null, ops: StudioProperty[], past: StudioProperty[][]): Promise<void> {
  const original = previous?.original ?? app.files.value;
  if (ops.some(edit => edit.path === "" && edit.key === "title" && typeof edit.value === "string" && !edit.value.trim())) {
    pending.value = { host, original, ops, past, preview: null, phase: "error", message: "Enter a screen title before saving." };
    return;
  }
  const checking: Draft = { host, original, ops, past, preview: previous?.preview ?? null, phase: "checking", message: null };
  checking.validation = validateDraft(checking);
  pending.value = checking;
  return checking.validation;
}

async function validateDraft(checking: Draft): Promise<void> {
  const { host, original, ops } = checking;
  try {
    const result = await dryEdit(original, ops);
    const writes = Object.fromEntries(Object.entries(result.files).filter(([path, text]) => original[path] !== text));
    const files = { ...original, ...writes };
    const model = await getCore().model(files);
    if (pending.value !== checking || app.host.value !== host) return;
    pending.value = Object.keys(writes).length ? { ...checking, preview: { writes, files, model }, phase: "ready" } : null;
  } catch (error) {
    if (pending.value !== checking || app.host.value !== host) return;
    pending.value = { ...checking, phase: "error", message: "Could not stage this change. Adjust the property or discard the draft. " + (error instanceof Error ? error.message : String(error)) };
  }
}

/** Preview data remains applicable while the source files used to make it are the current ones. */
export function applicableDraft(draft: Draft | null, files: Files): Preview | null {
  const preview = draft?.preview;
  if (!draft || !preview || !Object.keys(preview.writes).every(path => files[path] === draft.original[path])) return null;
  return preview;
}

/** Clear only the current draft. A save in progress owns its snapshot. */
export function discardScreenDraft(): void {
  if (screenDraft.value?.phase !== "saving") pending.value = null;
}

/** generatedPages is every page generated from files, with null for each obsolete one. */
async function generatedPages(files: Files): Promise<Record<string, string | null>> {
  const pages = await getCore().generate(files);
  const { removed } = await getCore().edit(files, [{ op: "generate" }]);
  return editChanges({ files: pages, ...(removed ? { removed } : {}) });
}

/** Commit the validated draft and its generated outputs through the normal write and undo queue. */
export async function saveScreenDraft(): Promise<void> {
  let draft = screenDraft.value;
  const host = draft?.host;
  while (draft?.phase === "checking" && draft.host === host) {
    await draft.validation;
    draft = screenDraft.value;
  }
  if (draft?.phase !== "ready" || draft.host !== host) return;
  const source = app.files.value;
  const preview = applicableDraft(draft, source);
  if (!preview) {
    pending.value = { ...draft, phase: "error", message: "The source changed after editing began. Discard the draft and edit the latest file." };
    return;
  }
  const saving: Draft = { ...draft, phase: "saving" };
  pending.value = saving;
  const plan = await planDraftSave(source, preview.writes, generatedPages);
  if (pending.value !== saving || app.host.value !== draft.host) return;
  const outcome = await projectCommand(
    onChange => app.applyChanges(plan.writes, onChange, plan.expected),
    "saved",
    { commitScreenDraft: true, label: opsLabel(draft.ops) },
  );
  if (pending.value !== saving || app.host.value !== draft.host) return;
  if (outcome === "saved" || outcome === "pending") {
    pending.value = null;
    if (plan.generationProblem) {
      app.notice.value = "Source saved. Could not update generated outputs: " + plan.generationProblem + ". Run Generate Pages after fixing the cause.";
    }
  } else if (outcome === "failed" && Object.entries(preview.writes).every(([path, text]) => app.files.value[path] === text)) {
    // The existing retry notice owns a write that made it to the app's pending file queue.
    pending.value = null;
  } else {
    pending.value = { ...draft, phase: "ready", message: "The draft was kept. Review the project notice and try Save Changes again." };
  }
}
