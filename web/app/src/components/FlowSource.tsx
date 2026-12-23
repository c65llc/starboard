// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The flow's source pane: the front matter as fields, the body in
// CodeMirror (src/flows/codemirror.ts, loaded on first use), and the
// findings lint has for this file, each a button to its line.

import { useEffect, useRef, useState } from "preact/hooks";
import type { Completion } from "@codemirror/autocomplete";
import type { Flow, Model } from "@c65llc/starboard-core";

import { metaValue, splitFlow } from "../flows/body.ts";
import type { FlowView } from "../flows/codemirror.ts";
import { refSyntax, regionNames } from "../flows/refs.ts";
import type { RefContext } from "../flows/refs.ts";
import type { FlowSession } from "../flows/session.ts";
import { app } from "../store.ts";
import { diagramRecovery } from "./FlowDiagram.tsx";

interface Props {
  session: FlowSession;
  flow: Flow;
  model: Model;
  diagramIssue?: { line: number; fileLine: number } | undefined;
}

/** completions are the screens, or one screen's regions, autocomplete offers. */
function completions(model: Model, ctx: Exclude<RefContext, null>): Completion[] {
  if (ctx.kind === "screen") return model.screens.map((s) => ({ label: s.id, detail: s.title, type: "screen" }));
  const screen = model.screens.find((s) => s.id === ctx.screen);
  return screen ? regionNames(screen).map((name) => ({ label: name, type: "region" })) : [];
}

const LABELS: Record<string, string> = {
  id: "ID",
  title: "Title",
  status: "Status",
  entry: "Entry screen",
  actors: "Actors",
  platforms: "Platforms",
};

const HINTS: Record<string, string> = {
  actors: "Separate with commas",
  platforms: "Separate with commas; none means every platform",
};

/** Fields shows a field for every front matter key core's flow parser accepts (model.flowKeys). */
function Fields({ session, flow, model }: Props) {
  const drafts = session.drafts.value;
  const invalid = session.plan().invalid;
  const value = (key: string) => drafts[key] ?? metaValue(flow, key);
  const ids = model.screens.map((s) => s.id);
  const field = (key: string) => {
    const label = LABELS[key] ?? key;
    const id = `flow-field-${key}`;
    const bad = invalid.includes(key);
    const hint = bad ? `${label} is required: fill it in to save the flow.` : key === "id" ? "The file's name, so it is not changed here." : HINTS[key];
    const describe = hint ? `${id}-hint` : undefined;
    const common = {
      id,
      "aria-invalid": bad ? ("true" as const) : undefined,
      "aria-describedby": describe,
    };
    const set = (v: string) => session.setMeta(key, v);
    let control;
    if (key === "id") {
      // Lint refuses an ID that is not the file's name, so the only change offered is back to it.
      control = (
        <>
          <input {...common} type="text" value={value(key)} readOnly />
          {value(key) !== flow.id ? (
            <button type="button" class="button button--small" onClick={() => set(flow.id)}>
              Use {flow.id}
            </button>
          ) : null}
        </>
      );
    } else if (key === "status") {
      const v = value(key);
      control = (
        <select {...common} value={v} onChange={(e) => set(e.currentTarget.value)}>
          {v === "" ? <option value="">(none)</option> : null}
          <option value="shipped">shipped</option>
          <option value="proposed">proposed</option>
        </select>
      );
    } else if (key === "entry") {
      const v = value(key);
      control = (
        <select {...common} value={v} onChange={(e) => set(e.currentTarget.value)}>
          {v === "" ? <option value="">(none)</option> : null}
          {v !== "" && !ids.includes(v) ? <option value={v}>{`${v} (not registered)`}</option> : null}
          {ids.map((sid) => (
            <option key={sid} value={sid}>
              {sid}
            </option>
          ))}
        </select>
      );
    } else {
      control = <input {...common} type="text" value={value(key)} onInput={(e) => set(e.currentTarget.value)} />;
    }
    return (
      <div key={key} class={`field flow-fields__field flow-fields__field--${key}${bad ? " field--invalid" : ""}`}>
        <label for={id}>{label}</label>
        {control}
        {hint ? (
          <span id={`${id}-hint`} class={bad ? "field__problem" : "field__hint"}>
            {hint}
          </span>
        ) : null}
      </div>
    );
  };
  return (
    <fieldset class="flow-fields">
      <legend class="visually-hidden">Front matter</legend>
      {model.flowKeys.map(field)}
    </fieldset>
  );
}

function Findings({ session, diagramIssue }: Pick<Props, "session" | "diagramIssue">) {
  const { marks } = session.findings.value;
  // The body is linted as it is typed; the front matter's fields are saved first, so its findings are the project's.
  const { bodyLine } = splitFlow(app.files.value[session.path] ?? "");
  const outside = (app.lint.value?.diagnostics ?? []).filter((d) => d.file === session.path && (d.line === undefined || d.line < bodyLine));
  const total = marks.length + outside.length + Number(Boolean(diagramIssue));
  return (
    <section class="findings" aria-labelledby="flow-findings-title">
      <h2 id="flow-findings-title" class="findings__title">
        Findings in this file
      </h2>
      {total === 0 ? <p class="findings__none">None.</p> : null}
      <ul class="findings__list">
        {diagramIssue ? (
          <li class="finding finding--warning">
            <button type="button" class="link-button finding__where" onClick={() => session.reveal(diagramIssue.line)}>
              Line {diagramIssue.fileLine}
            </button>
            <code class="finding__rule">diagram-preview</code>
            <span>{diagramRecovery}</span>
          </li>
        ) : null}
        {outside.map((d, i) => (
          <li key={`o${i}`} class={`finding finding--${d.severity === "error" ? "error" : "warning"}`}>
            <span class="finding__where">{d.line ? `Front matter, line ${d.line}` : "Whole file"}</span>
            <code class="finding__rule">{d.rule}</code>
            <span>{d.message}</span>
          </li>
        ))}
        {marks.map((m, i) => (
          <li key={`m${i}`} class={`finding finding--${m.severity}`}>
            <button type="button" class="link-button finding__where" onClick={() => session.reveal(m.line)}>
              {`Line ${m.fileLine}`}
            </button>
            <code class="finding__rule">{m.rule}</code>
            <span>{m.message}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FlowSource({ session, flow, model, diagramIssue }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const name = flow.file.split("/").pop() ?? flow.file;
  const modelRef = useRef(model);
  modelRef.current = model;

  useEffect(() => {
    let live = true;
    let view: FlowView | null = null;
    import("../flows/codemirror.ts")
      .then((cm) => {
        if (!live || !host.current) return;
        view = cm.mount(host.current, {
          text: session.body.value,
          label: `Markdown of ${name}`,
          syntax: refSyntax(modelRef.current.refPattern),
          complete: (ctx) => completions(modelRef.current, ctx),
          lint: (body) => session.lint(body),
          onChange: (body) => session.edited(body),
        });
        session.attach(view);
      })
      .catch((err: unknown) => live && setFailed(err instanceof Error ? err.message : String(err)));
    return () => {
      live = false;
      view?.destroy();
    };
  }, [session, name]);

  return (
    <section class="flow-source" aria-label="Source">
      <div class="flow-source__bar">
        <code>{flow.file}</code>
        <span>Type @ to insert a screen or region</span>
      </div>
      <Fields session={session} flow={flow} model={model} />
      {failed ? <p class="alert">The editor could not load: {failed}</p> : null}
      <div class="flow-source__editor" ref={host} />
      <Findings session={session} diagramIssue={diagramIssue} />
    </section>
  );
}
