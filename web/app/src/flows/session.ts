// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// One flow open in the editor: the drafts of its sections and of its front
// matter fields, the body as text for the Source view, the live findings,
// and saving. A save sends one op for each thing that changed (body.ts
// saveOps) through app.applyEdit: at once for what is done in one go (a
// card dropped, a step moved) and on ⌘/Ctrl-S, or after 1.5 s idle for what
// is typed. The app's queue runs saves one at a time, so none is held back
// here. Each save is a step of the project's undo; a text field's own undo
// comes first.
//
// The sections and the body are two ways to edit the same text, so only one
// is ever a draft: the editor saves before it changes from one to the other.
//
// The editor follows the file: after a save it shows core's formatted text
// unless the user typed on meanwhile. After a fresh read of the folder
// (app.reads: a reload because some file changed on disk) it keeps the
// drafts if this file is as it was, and otherwise shows the file as it now
// is and drops the drafts, which were of a version that is gone.
// A save queued before that reload is discarded by the queue, so the next
// save starts from the outside change instead of overwriting it.

import { batch, computed, signal } from "@preact/signals";
import type { Diagnostic, EditOp } from "@c65llc/starboard-core";

import { getCore } from "../core.ts";
import { words } from "../screens/editor.ts";
import { recorded } from "../screens/history.ts";
import type { EditOutcome } from "../state.ts";
import { app } from "../store.ts";
import { bodyMarks, saveOps, splitFlow } from "./body.ts";
import type { BodyMark, MetaDrafts, MetaKey, SavePlan, SectionDrafts } from "./body.ts";
import type { FlowView } from "./codemirror.ts";
import { refSyntax } from "./refs.ts";

/** How long the editor waits after the last keystroke before it saves. */
export const AUTOSAVE_MS = 1500;

export interface Findings {
  marks: BodyMark[];
  /** The file's findings that are not on a body line: the front matter, the whole file. */
  outside: Diagnostic[];
}

export class FlowSession {
  readonly flow: string;
  readonly path: string;
  /** The body as the editor holds it now. */
  readonly body = signal("");
  /** The front matter fields as typed, where they differ from the file. */
  readonly drafts = signal<MetaDrafts>({});
  /** The sections as edited, where they differ from the file. */
  readonly sections = signal<SectionDrafts>({});
  /** The base the editor's text is a draft of: the file's body when last followed. */
  private readonly base = signal("");
  readonly findings = signal<Findings>({ marks: [], outside: [] });
  /** The last save's outcome in words, or "Saving…". */
  readonly status = signal<string | null>(null);
  readonly dirty = computed(() => this.body.value !== this.base.value || Object.keys(this.drafts.value).length > 0 || Object.keys(this.sections.value).length > 0);

  private view: FlowView | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private sent: string | null = null;
  private seenReads = -1;

  constructor(flow: string, path: string) {
    this.flow = flow;
    this.path = path;
  }

  /** attach gives the session its text editor, once CodeMirror has loaded, or takes it away. */
  attach(view: FlowView | null): void {
    this.view = view;
    view?.set(this.body.value, true);
  }

  /** sync follows the file as app.files holds it (text) after the reads-th read of the folder. */
  sync(text: string | undefined, reads: number): void {
    const next = splitFlow(text ?? "").body;
    if (reads !== this.seenReads) {
      this.seenReads = reads;
      this.sent = null;
      if (next === this.base.value) {
        // The folder was read again, but this file did not change: the
        // draft is still of it. A save the reload discarded is re-armed.
        if (this.dirty.value) this.schedule();
        return;
      }
      // This file changed on disk: the draft is of a version that is gone.
      clearTimeout(this.timer);
      this.timer = undefined;
      this.drafts.value = {};
      this.sections.value = {};
      this.show(next, true, true);
      return;
    }
    if (next === this.base.value) return;
    const current = this.body.value;
    this.show(next, current === this.sent || current === this.base.value);
  }

  /** show makes next the base, and the editor's text too when replace (at once when force). */
  private show(next: string, replace: boolean, force = false): void {
    batch(() => {
      this.base.value = next;
      if (replace) this.body.value = next;
    });
    if (replace) this.view?.set(next, force);
  }

  /** edited takes the editor's new text and schedules a save. */
  edited(body: string): void {
    this.body.value = body;
    this.schedule();
  }

  /**
   * change takes a section's new draft: saved at once when it is a change
   * done in one go, or after the idle time when it is still being typed.
   */
  change(section: SectionDrafts, when: "now" | "idle" = "now"): void {
    this.sections.value = { ...this.sections.value, ...section };
    if (when === "now") void this.save();
    else this.schedule();
  }

  /** setMeta takes a field's new value: saved after the idle time, as it may still be being typed, or at once. */
  setMeta(key: MetaKey, value: string, when: "now" | "idle" = "idle"): void {
    this.drafts.value = { ...this.drafts.value, [key]: value };
    if (when === "now") void this.save();
    else this.schedule();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.save(), AUTOSAVE_MS);
  }

  /** plan is what saving now would send, and what is held back. */
  plan(): SavePlan {
    const flow = app.model.value?.flows.find((f) => f.id === this.flow);
    if (!flow) return { ops: [], invalid: [], emptyStep: 0 };
    return saveOps(flow, app.files.value[this.path] ?? "", this.body.value, this.drafts.value, this.sections.value);
  }

  /** isTextDirty is whether the body or a section still differs from the file, as when its save was refused. */
  isTextDirty(): boolean {
    return this.body.peek() !== this.base.peek() || Object.keys(this.sections.peek()).length > 0;
  }

  /** save sends what changed, through the app's queue. */
  save(): Promise<EditOutcome | null> {
    const { ops } = this.plan();
    return this.send(ops, ops.every((op) => op.op === "setFlowSteps") ? "Edit Steps" : "Edit Flow");
  }

  /** convert rewrites a flow in the older format in sections. */
  convert(): Promise<EditOutcome | null> {
    return this.send([...this.plan().ops, { op: "migrateFlow", flow: this.flow }], "Convert Flow");
  }

  private async send(ops: EditOp[], label: string): Promise<EditOutcome | null> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const meta = this.drafts.value;
    const sections = this.sections.value;
    if (ops.length === 0) {
      this.settle(meta, sections);
      return null;
    }
    const body = this.body.value;
    this.sent = body;
    this.status.value = "Saving…";
    const route = { name: "flowEdit", flow: this.flow } as const;
    const here = { beforeRoute: route, afterRoute: route };
    let outcome: EditOutcome;
    try {
      outcome = await recorded(label, (onChange) => app.applyEdit(ops, onChange), here);
      this.status.value = words(outcome);
    } catch (err) {
      this.status.value = `Not saved: ${err instanceof Error ? err.message : String(err)}`;
      return "failed";
    } finally {
      if (this.sent === body) this.sent = null;
    }
    if (outcome === "saved" || outcome === "pending") this.settle(meta, sections);
    return outcome;
  }

  /**
   * settle drops the drafts that were saved, or that are what the file holds
   * already: they come from the file now. One changed since stays, and so
   * does one that was held back: an emptied required field, or the steps
   * while one of them has no words.
   */
  private settle(meta: MetaDrafts, sections: SectionDrafts): void {
    const { invalid, emptyStep } = this.plan();
    batch(() => {
      const fields = Object.entries(this.drafts.value).filter(([key, v]) => invalid.includes(key) || meta[key] !== v);
      if (fields.length !== Object.keys(this.drafts.value).length) this.drafts.value = Object.fromEntries(fields) as MetaDrafts;
      const now = this.sections.value;
      const left: SectionDrafts = {};
      if (now.description !== undefined && now.description !== sections.description) left.description = now.description;
      if (now.path && now.path !== sections.path) left.path = now.path;
      if (now.steps && (now.steps !== sections.steps || emptyStep > 0)) left.steps = now.steps;
      if (Object.keys(left).length !== Object.keys(now).length) this.sections.value = left;
    });
  }

  /** lint lints the project with body in place of the file's, and keeps this file's findings. */
  async lint(body: string): Promise<BodyMark[]> {
    const files = app.files.value;
    const { head, bodyLine } = splitFlow(files[this.path] ?? "");
    const result = await getCore().lint({ ...files, [this.path]: head + body });
    const pattern = app.model.value?.refPattern;
    if (!pattern) return [];
    const found = bodyMarks(result.diagnostics, this.path, bodyLine, body, refSyntax(pattern));
    this.findings.value = found;
    return found.marks;
  }

  /** relint lints again, as when another file of the project changed. */
  relint(): void {
    this.view?.relint();
  }

  reveal(line: number): void {
    this.view?.reveal(line);
  }

  /** close saves a change still waiting for its autosave, and lets the editor go. */
  close(): void {
    if (this.timer !== undefined) void this.save();
    this.view = null;
  }
}
