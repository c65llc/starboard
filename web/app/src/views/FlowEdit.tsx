// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The flow editor (#/flows/<id>/edit). Visual is a flow's sections, each
// edited in its own way: the canvas (where it goes), the description and
// the steps, with the front matter and what is selected in the inspector.
// Source is the same file as text. Saving is src/flows/session.ts: at once
// for what is done in one go, 1.5 s after the last key for what is typed,
// or on ⌘/Ctrl-S. A flow in the older format is offered a conversion.

import { signal } from "@preact/signals";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Diagnostic, Flow, FlowPath, Model, Screen } from "@c65llc/starboard-core";

import { DeleteFlow } from "../components/DeleteFlow.tsx";
import { FlowCanvas } from "../components/FlowCanvas.tsx";
import type { FlowCanvasPort } from "../components/FlowCanvas.tsx";
import { FlowDescription } from "../components/FlowDescription.tsx";
import { FlowFields } from "../components/FlowFields.tsx";
import { FlowInspector } from "../components/FlowInspector.tsx";
import { errorsByFile, FlowList } from "../components/FlowList.tsx";
import { FlowModes } from "../components/FlowModes.tsx";
import { FlowSource } from "../components/FlowSource.tsx";
import { FlowSteps } from "../components/FlowSteps.tsx";
import { ScreenPalette } from "../components/ScreenPalette.tsx";
import { InInspector, InSidebar } from "../components/Slots.tsx";
import { addMove, addPlace, linkRegion, placeAt, screenStop, stopKey } from "../flows/path.ts";
import type { FlowSelection } from "../flows/path.ts";
import { refSyntax } from "../flows/refs.ts";
import { FlowSession } from "../flows/session.ts";
import { stepTexts, unvisited, visitAll } from "../flows/steps.ts";
import type { Unvisited } from "../flows/steps.ts";
import { useThumbs } from "../flows/use-thumbs.ts";
import type { Route } from "../router.ts";
import { app, registerPendingDraft } from "../store.ts";
import "./flows.css";

/** useSaveKey saves on ⌘/Ctrl-S anywhere on the page while the flow editor shows. */
function useSaveKey(session: FlowSession) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void session.save();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [session]);
}

/** The least the canvas and the document below it are given when the divider between them moves. */
const LEAST_PANE = 140;
const PANE_STEP = 24;

/** Divider sets the canvas's height: dragged, or with the arrow keys. */
function Divider({ height, resize }: { height: number | null; resize(height: number): void }) {
  const measure = (el: Element) => {
    const canvas = el.previousElementSibling?.getBoundingClientRect();
    const both = el.parentElement?.getBoundingClientRect();
    return { top: canvas?.top ?? 0, height: canvas?.height ?? 0, most: Math.max(LEAST_PANE, (both?.bottom ?? 0) - (canvas?.top ?? 0) - LEAST_PANE) };
  };
  const put = (el: Element, next: number) => resize(Math.round(Math.min(measure(el).most, Math.max(LEAST_PANE, next))));
  return (
    <div
      class="flow-divider"
      role="separator"
      aria-orientation="horizontal"
      aria-label="Canvas height"
      aria-valuenow={height ?? 0}
      aria-valuetext={height === null ? "Half the window" : `${height} pixels`}
      tabIndex={0}
      onPointerDown={(e) => {
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        const { top } = measure(el);
        const onMove = (ev: PointerEvent) => put(el, ev.clientY - top);
        const end = () => {
          el.removeEventListener("pointermove", onMove);
          el.removeEventListener("pointerup", end);
          el.removeEventListener("pointercancel", end);
        };
        el.addEventListener("pointermove", onMove);
        el.addEventListener("pointerup", end);
        el.addEventListener("pointercancel", end);
      }}
      onKeyDown={(e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        put(e.currentTarget, measure(e.currentTarget).height + (e.key === "ArrowUp" ? -PANE_STEP : PANE_STEP));
      }}
    />
  );
}

/** Drift says the text names screens the flow does not visit, and adds them. */
function Drift({ missing, screens, add }: { missing: readonly Unvisited[]; screens: ReadonlyMap<string, Screen>; add(): void }) {
  if (missing.length === 0) return null;
  return (
    <div class="flow-drift" role="status">
      <p>
        The text names {missing.map((m) => screens.get(m.screen)?.title || m.screen).join(", ")}, which the flow does not visit.
      </p>
      <button type="button" class="button button--small" onClick={add}>
        Add to the flow
      </button>
    </div>
  );
}

interface VisualProps {
  session: FlowSession;
  flow: Flow;
  model: Model;
}

/** Visual is the flow as sections: the canvas, and under it the description and the steps. */
function Visual({ session, flow, model }: VisualProps) {
  const drafts = session.sections.value;
  const path = drafts.path ?? flow.path;
  const saved = useMemo(() => stepTexts(flow.steps), [flow.steps]);
  const steps = drafts.steps ?? saved;
  const description = drafts.description ?? flow.description;
  const entry = session.drafts.value["entry"] ?? flow.entry;
  const screens = useMemo(() => new Map(model.screens.map((s) => [s.id, s])), [model.screens]);
  const syntax = refSyntax(model.refPattern);
  const [selection, select] = useState<FlowSelection | null>(null);
  // An undo, or the file changing, can take away what was selected.
  const place = selection ? placeAt(path, selection.key) : undefined;
  const shown = !selection || !place ? null : selection.move !== undefined && !place.moves[selection.move] ? { key: selection.key } : selection;
  const [height, setHeight] = useState<number | null>(null);
  const port = useRef<FlowCanvasPort | null>(null);
  const thumb = useThumbs(model, app.files.value, [...new Set(path.places.map((p) => p.screen))].filter(Boolean));
  const change = (next: FlowPath) => {
    if (next !== path) session.change({ path: next });
  };
  /** add puts a screen in the flow after the selected card, or on its own. */
  const add = (screen: string) => {
    const stop = screenStop(screen);
    const key = stopKey(stop);
    if (place && stopKey(place) !== key && !place.moves.some((m) => stopKey(m.to) === key)) change(addMove(path, stopKey(place), stop, linkRegion(screens, place, stop)));
    else change(addPlace(path, stop));
    select({ key });
  };
  const missing = unvisited([description, ...steps.flatMap((s) => [s.text, ...s.branches])], path, screens, syntax);
  const diagnostics = app.lint.value?.diagnostics;
  const problems = useMemo(() => {
    const out = new Map<number, string>();
    for (const d of diagnostics ?? []) {
      if (d.file !== flow.file || d.line === undefined || d.severity !== "error") continue;
      // A step's lines run to the next step's first.
      const at = flow.steps.findIndex((s, i) => s.line > 0 && d.line !== undefined && d.line >= s.line && d.line < (flow.steps[i + 1]?.line ?? Infinity));
      if (at >= 0) out.set(at, d.message);
    }
    return out;
  }, [diagnostics, flow]);
  return (
    <>
      <InSidebar>
        <ScreenPalette screens={model.screens} thumb={thumb} port={port} add={add} />
      </InSidebar>
      <InInspector>
        <FlowInspector session={session} flow={flow} model={model} path={path} screens={screens} selection={shown} select={select} change={change} />
      </InInspector>
      <div class="flow-visual">
        <div class="flow-visual__canvas" style={height === null ? undefined : { flexBasis: `${height}px` }}>
          <FlowCanvas path={path} entry={entry} screens={screens} selection={shown} select={select} change={change} thumb={thumb} port={port} />
        </div>
        <Divider height={height} resize={setHeight} />
        <div class="flow-visual__text">
          <Drift missing={missing} screens={screens} add={() => change(visitAll(path, missing, screens))} />
          <FlowDescription value={description} change={(text) => session.change({ description: text }, "idle")} />
          <FlowSteps
            flow={flow}
            steps={steps}
            path={path}
            screens={screens}
            syntax={syntax}
            problems={drafts.steps ? NO_PROBLEMS : problems}
            current={place?.screen || undefined}
            change={(next, when) => session.change({ steps: next }, when)}
          />
        </div>
      </div>
    </>
  );
}

const NO_PROBLEMS: ReadonlyMap<number, string> = new Map();

/** Convert offers to put a flow in the older format in sections, which is what the canvas and the steps edit. */
function Convert({ session }: { session: FlowSession }) {
  return (
    <div class="flow-convert">
      <h2>This flow is in the older format</h2>
      <p>
        Convert it to edit it on the canvas and step by step. The file keeps everything it says: the description, the flow and the steps become its three sections. Undo takes it back.
      </p>
      <button type="button" class="button button--primary" onClick={() => void session.convert()}>
        Convert this flow
      </button>
    </div>
  );
}

/** Unread says which lines of the flow cannot be read: the canvas would show only part of it, and a change would lose them. */
function Unread({ findings, show }: { findings: readonly Diagnostic[]; show(): void }) {
  return (
    <div class="flow-convert">
      <h2>Part of this flow can’t be read</h2>
      <p>Put it right in Source to use the canvas and the steps again.</p>
      <ul>
        {findings.map((d, i) => (
          <li key={i}>
            Line {d.line}: {d.message}
          </li>
        ))}
      </ul>
      <button type="button" class="button button--primary" onClick={show}>
        Open Source
      </button>
    </div>
  );
}

/** Which way the editor shows a flow; it stays as it was left from one flow to the next. */
const isSource = signal(false);

function Editor({ session }: { session: FlowSession }) {
  const model = app.model.value;
  const files = app.files.value;
  const text = files[session.path];
  const reads = app.reads.value;
  const flow = model?.flows.find((f) => f.id === session.flow);

  // Follow the file first, so the editor mounts holding it.
  useEffect(() => session.sync(text, reads), [session, text, reads]);
  useEffect(() => session.relint(), [session, files]);
  useEffect(() => () => session.close(), [session]);
  useEffect(() => registerPendingDraft(session.dirty, session.path), [session]);
  useSaveKey(session);
  if (!model || !flow) return null;

  const unread = (app.lint.value?.diagnostics ?? []).filter((d) => d.file === session.path && d.rule === "flow-section-invalid");
  const status = session.status.value;
  const { invalid, emptyStep } = session.plan();
  const isRefused = status?.startsWith("Not saved") ?? false;
  const held = invalid.length > 0 ? "Not saved: a required field is empty." : emptyStep > 0 ? `Not saved: step ${emptyStep} has no words.` : null;
  const line = status === "Saving…" || isRefused ? status : (held ?? (session.dirty.value ? "Saving…" : (status ?? "Changes save as you make them.")));
  /** show changes the view, once what was edited in this one is saved: the two edit the same text. */
  const show = async (source: boolean) => {
    if (session.dirty.peek()) await session.save();
    if (session.isTextDirty()) return;
    isSource.value = source;
  };

  return (
    <div class="flow-edit__body">
      <div class="flow-edit__head">
        <h1>{flow.title || flow.id}</h1>
        <span class={`chip chip--${flow.status === "proposed" ? "proposed" : "shipped"}`}>{flow.status || "no status"}</span>
        <FlowModes flow={flow.id} current="edit" />
        <div class="modes" role="group" aria-label="Edit as">
          <button type="button" aria-pressed={!isSource.value} onClick={() => void show(false)}>
            Visual
          </button>
          <button type="button" aria-pressed={isSource.value} onClick={() => void show(true)}>
            Source
          </button>
        </div>
        <span class="flow-edit__status" role="status">
          {line}
        </span>
        {isRefused ? (
          <button type="button" class="button button--small" onClick={() => void session.save()}>
            Save again
          </button>
        ) : null}
        <DeleteFlow flow={flow} session={session} />
      </div>
      {isSource.value || !flow.hasSections || unread.length > 0 ? (
        <>
          <InInspector>
            <aside class="flow-inspector" aria-label="Inspector">
              <section class="flow-inspector__part" aria-labelledby="flow-fields-title">
                <h2 id="flow-fields-title">Flow</h2>
                <FlowFields session={session} flow={flow} model={model} />
              </section>
            </aside>
          </InInspector>
          {flow.hasSections ? null : <Convert session={session} />}
          {unread.length > 0 && !isSource.value ? <Unread findings={unread} show={() => void show(true)} /> : null}
          {isSource.value ? <FlowSource session={session} flow={flow} model={model} /> : null}
        </>
      ) : (
        <Visual session={session} flow={flow} model={model} />
      )}
    </div>
  );
}

export function FlowEdit({ route }: { route: Route }) {
  const model = app.model.value;
  const id = route.name === "flowEdit" ? route.flow : "";
  const flow = model?.flows.find((f) => f.id === id);
  const path = flow?.file;
  const session = useMemo(() => (path ? new FlowSession(id, path) : null), [id, path]);
  const diagnostics = app.lint.value?.diagnostics;
  const errors = useMemo(() => errorsByFile(diagnostics ?? []), [diagnostics]);

  return (
    <div class="flows">
      <InSidebar>
        <FlowList flows={model?.flows ?? []} current={id} errors={errors} model={model} />
      </InSidebar>
      <main id="main" class="flow-edit">
        {!model ? (
          <p class="view__note">Reading the project…</p>
        ) : !session ? (
          <>
            <h1>Flows</h1>
            <p class="view__note">There is no flow {id} in this project.</p>
          </>
        ) : (
          <Editor key={session.flow} session={session} />
        )}
      </main>
    </div>
  );
}
