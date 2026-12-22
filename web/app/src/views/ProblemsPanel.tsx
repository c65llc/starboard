// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The project's problems over whatever view is showing, opened from the
// toolbar's indicator. The ones about that view come first, so the work in
// front of the reader is not left for a list somewhere else. Choosing one
// goes to it; Escape or Close leaves the view as it was.

import type { Diagnostic, Model } from "@c65llc/starboard-core";
import { useEffect, useRef } from "preact/hooks";

import { replaceRoute, withoutProblems } from "../router.ts";
import type { Route } from "../router.ts";
import { registryPath } from "../screens/editor.ts";
import { targetOf } from "../screens/logic.ts";
import { app } from "../store.ts";
import { Findings, FixButton } from "./LintPanel.tsx";

/** hereIn says what a view is of, in the words its problems are headed with, and whether a finding is about it. */
export function hereIn(route: Route, model: Model, registry: string): { name: string; isHere(d: Diagnostic): boolean } | null {
  const about = (kind: "screen" | "flow" | "widget", id: string | undefined) =>
    id === undefined
      ? null
      : {
          name: `On this ${kind}`,
          isHere: (d: Diagnostic) => {
            const target = targetOf(d, model.screens, model.flows, registry, model.widgets);
            return (target.kind === "screen" && kind === "screen" && target.screen === id) || (target.kind === "flow" && kind === "flow" && target.flow === id) || (target.kind === "widget" && kind === "widget" && target.widget === id);
          },
        };
  switch (route.name) {
    case "screens":
      return about("screen", route.screen ?? model.screens[0]?.id);
    case "play":
    case "map":
      return about("screen", route.screen);
    case "flowEdit":
    case "flowWalk":
      return about("flow", route.flow);
    case "widgets":
      return about("widget", route.widget);
  }
  return null;
}

export function ProblemsPanel({ route }: { route: Route }) {
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<Element | null>(null);
  const lint = app.lint.value;
  const model = app.model.value;
  const close = () => {
    replaceRoute(withoutProblems(route));
    if (opener.current instanceof HTMLElement) opener.current.focus();
  };
  useEffect(() => {
    opener.current = document.activeElement;
    panel.current?.focus();
  }, []);
  const diagnostics = lint?.diagnostics ?? [];
  const here = model ? hereIn(route, model, registryPath.value) : null;
  const near = here ? diagnostics.filter(here.isHere) : [];
  const far = here ? diagnostics.filter((d) => !here.isHere(d)) : diagnostics;
  return (
    <section
      class="problems-panel"
      role="dialog"
      aria-labelledby="problems-panel-title"
      tabIndex={-1}
      ref={panel}
      // It lies over the view, so once focus goes on to the view it is out of the way: nothing focused is left under it.
      onFocusOut={(e) => {
        const to = e.relatedTarget;
        if (!(to instanceof Element) || panel.current?.contains(to) || to.closest(".problems")) return;
        replaceRoute(withoutProblems(route));
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        close();
      }}
    >
      <div class="problems-panel__head">
        <h2 id="problems-panel-title">All problems</h2>
        <FixButton diagnostics={diagnostics} />
        <button type="button" class="button button--small" onClick={close}>
          Close
        </button>
      </div>
      {!lint ? (
        <p class="lint-panel__note">Linting…</p>
      ) : diagnostics.length === 0 ? (
        <p class="lint-panel__note">No findings: the project lints clean.</p>
      ) : (
        <>
          {here && near.length > 0 ? (
            <>
              <h3>{here.name}</h3>
              <Findings diagnostics={near} />
            </>
          ) : null}
          {here && near.length > 0 && far.length > 0 ? <h3>Elsewhere</h3> : null}
          {far.length > 0 ? <Findings diagnostics={far} /> : null}
        </>
      )}
    </section>
  );
}
