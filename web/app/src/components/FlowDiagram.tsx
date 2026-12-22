// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The flow's Mermaid diagram, drawn live from the body being edited.
// Mermaid loads on first use (src/flows/mermaid.ts says how it is kept
// within the CSP); the drawing sits in a shadow root whose stylesheets are
// constructed ones, Mermaid's and the app's overrides, so no <style> or
// style attribute ever reaches the page. Nodes labelled with a registered
// screen's reference become links to it, so the diagram is drawn again
// when the set of screens changes. Each drawing is made with its own
// stylesheet, and the shown drawing and its rules are swapped together
// once it is done: typing never restyles the drawing on show, and one
// that fails gives the designer a linked, ordered fallback.

import { useEffect, useRef, useState } from "preact/hooks";
import type { FlowStep } from "@c65llc/starboard-core";

import type { RefSyntax } from "../flows/refs.ts";
import { hrefFor } from "../router.ts";
import { RefText } from "./RefText.tsx";

interface Props {
  source: string;
  syntax: RefSyntax;
  /** The registered screens' IDs: a node labelled with a reference to one is a link. */
  screens: ReadonlySet<string>;
  steps: FlowStep[];
  onFailure(failure: DiagramFailure | null): void;
}

/** A failure from a particular source revision and its Mermaid line, when available. */
export interface DiagramFailure {
  source: string;
  detail: string;
  line: number | null;
}

const diagramNextStep = "Check the Mermaid source and use the flow steps to continue.";
export const diagramRecovery = "Diagram preview unavailable. " + diagramNextStep;

function findFailure(source: string, error: unknown): DiagramFailure {
  const detail = error instanceof Error ? error.message : String(error);
  const line = Number(/(?:parse|lexical) error on line (\d+)/i.exec(detail)?.[1] ?? "0");
  return { source, detail, line: line > 0 && Number.isSafeInteger(line) ? line : null };
}

/** How long the diagram waits after the last change before it redraws. */
const REDRAW_MS = 300;

/** The app's rules for a drawing whose root id is id: its colours are the tokens, for both themes. */
function overrides(id: string): string {
  const s = `#${id}`;
  return `
${s} { max-width: 100%; height: auto; }
${s} .node rect, ${s} .node polygon, ${s} .node circle, ${s} .node ellipse, ${s} .node path { fill: var(--color-surface); stroke: var(--color-border-strong); }
${s} .diagram__link .node rect, ${s} .diagram__link .node polygon, ${s} .diagram__link .node circle { fill: var(--color-ok-bg); stroke: var(--color-flow); stroke-width: 1.5px; }
${s} text, ${s} tspan, ${s} .label { fill: var(--color-ink); color: var(--color-ink); }
${s} a.diagram__link:focus-visible .node rect, ${s} a.diagram__link:focus-visible .node polygon, ${s} a.diagram__link:focus-visible .node circle { stroke: var(--color-focus); stroke-width: 4px; }
${s} .diagram__link text, ${s} .diagram__link tspan { fill: var(--color-flow); }
${s} .flowchart-link, ${s} .edgePath .path { stroke: var(--color-muted); }
${s} marker path, ${s} .arrowheadPath, ${s} .marker { fill: var(--color-muted); stroke: var(--color-muted); }
${s} .edgeLabel, ${s} .edgeLabel rect, ${s} .labelBkg { fill: var(--color-surface); background-color: var(--color-surface); }
${s} .cluster rect { fill: var(--color-surface-sunken); stroke: var(--color-border); }
`;
}

const BASE = `
:host { display: block; }
.diagram__canvas { display: flex; justify-content: center; }
a.diagram__link { cursor: pointer; }
/* The node's own outline marks focus (overrides, whose rules outweigh Mermaid's): an outline round an SVG link is not drawn alike everywhere. */
a.diagram__link:focus { outline: none; }
a.diagram__link:hover text { text-decoration: underline; }
`;

type State = { kind: "busy" } | { kind: "drawn" } | { kind: "error"; failure: DiagramFailure; hasDrawing: boolean };

export function FlowDiagram({ source, syntax, screens, steps, onFailure }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const sheets = useRef<{ mermaid: CSSStyleSheet; app: CSSStyleSheet; canvas: HTMLDivElement } | null>(null);
  const [state, setState] = useState<State>({ kind: "busy" });
  const screensRef = useRef(screens);
  screensRef.current = screens;
  // Changes when a screen is added, removed or renamed, not on every render.
  const screensKey = [...screens].sort().join("\n");

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    const base = new CSSStyleSheet();
    base.replaceSync(BASE);
    const mermaid = new CSSStyleSheet();
    const app = new CSSStyleSheet();
    root.adoptedStyleSheets = [base, mermaid, app];
    const canvas = document.createElement("div");
    canvas.className = "diagram__canvas";
    root.replaceChildren(canvas);
    sheets.current = { mermaid, app, canvas };
  }, []);

  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      const s = sheets.current;
      if (!s) return;
      // This drawing's own rules while Mermaid measures; the shown drawing keeps s.mermaid.
      const scratch = new CSSStyleSheet();
      import("../flows/mermaid.ts")
        .then((m) =>
          m.draw(source, scratch, {
            syntax,
            known: (screen) => screensRef.current.has(screen),
            href: (screen) => hrefFor({ name: "screens", screen }),
          }),
        )
        .then((d) => {
          if (!live) return;
          s.mermaid.replaceSync(d.css);
          s.app.replaceSync(overrides(d.id));
          s.canvas.replaceChildren(d.svg);
          onFailure(null);
          setState({ kind: "drawn" });
        })
        .catch((err: unknown) => {
          if (!live) return;
          const failure = findFailure(source, err);
          onFailure(failure);
          setState({ kind: "error", failure, hasDrawing: s.canvas.firstChild !== null });
        });
    }, REDRAW_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [source, syntax, screensKey, onFailure]);

  return (
    <figure class="diagram">
      <figcaption class="diagram__caption">Diagram · drawn from the mermaid block</figcaption>
      {state.kind === "busy" ? <p class="diagram__note">Drawing the diagram…</p> : null}
      {state.kind === "error" && state.failure.source === source ? (
        <>
          <p class="diagram__note diagram__note--error" role="status">The diagram could not be drawn. {diagramNextStep}</p>
          {state.hasDrawing ? <p class="diagram__note">The last drawing that worked is shown.</p> : null}
          <ol class="diagram__fallback" aria-label="Flow steps fallback">
            {steps.map(step => (
              <li key={step.number}>
                <RefText text={step.text} syntax={syntax} known={screen => screens.has(screen)} />
              </li>
            ))}
          </ol>
          <details class="diagram__note">
            <summary>Technical details</summary>
            <p>{state.failure.detail}</p>
          </details>
        </>
      ) : null}
      <div class="diagram__drawing" ref={host} hidden={state.kind === "error" && !state.hasDrawing} />
    </figure>
  );
}
