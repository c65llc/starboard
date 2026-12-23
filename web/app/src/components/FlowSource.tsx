// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The flow's Source view: the body as text in CodeMirror
// (src/flows/codemirror.ts, loaded on first use), and the findings lint has
// for this file, each a button to its line.

import { useEffect, useRef, useState } from "preact/hooks";
import type { Completion } from "@codemirror/autocomplete";
import type { Flow, Model } from "@c65llc/starboard-core";

import { splitFlow } from "../flows/body.ts";
import type { FlowView } from "../flows/codemirror.ts";
import { refChoices, refSyntax } from "../flows/refs.ts";
import type { RefContext } from "../flows/refs.ts";
import type { FlowSession } from "../flows/session.ts";
import { app } from "../store.ts";

interface Props {
  session: FlowSession;
  flow: Flow;
  model: Model;
}

/** completions are the screens, or one screen's regions, autocomplete offers. */
const completions = (model: Model, ctx: Exclude<RefContext, null>): Completion[] => refChoices(model.screens, ctx).map((c) => ({ ...c, type: ctx.kind }));

function Findings({ session }: Pick<Props, "session">) {
  const { marks } = session.findings.value;
  // The body is linted as it is typed; the front matter's fields are saved first, so its findings are the project's.
  const { bodyLine } = splitFlow(app.files.value[session.path] ?? "");
  const outside = (app.lint.value?.diagnostics ?? []).filter((d) => d.file === session.path && (d.line === undefined || d.line < bodyLine));
  const total = marks.length + outside.length;
  return (
    <section class="findings" aria-labelledby="flow-findings-title">
      <h2 id="flow-findings-title" class="findings__title">
        Findings in this file
      </h2>
      {total === 0 ? <p class="findings__none">None.</p> : null}
      <ul class="findings__list">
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

export function FlowSource({ session, flow, model }: Props) {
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
      session.attach(null);
      view?.destroy();
    };
  }, [session, name]);

  return (
    <section class="flow-source" aria-label="Source">
      <div class="flow-source__bar">
        <code>{flow.file}</code>
        <span>Type @ to insert a screen or region</span>
      </div>
      {failed ? <p class="alert">The editor could not load: {failed}</p> : null}
      <div class="flow-source__editor" ref={host} />
      <Findings session={session} />
    </section>
  );
}
