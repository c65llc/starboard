// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Walk through (#/flows/<id>/walk[/<n>]): the flow as a storyboard, from
// core.walkthrough on the chosen form factor. The current step is in the
// address, so a step can be linked to; moving between steps replaces the
// address rather than adding to history, so Back leaves the walkthrough.
// Each move is announced politely. The form factor is remembered for the session (src/flows/walk.ts).

import { useEffect, useMemo, useState } from "preact/hooks";
import type { Flow, Model, WalkStep } from "@c65llc/starboard-core";

import { errorsByFile, FlowList } from "../components/FlowList.tsx";
import { InSidebar } from "../components/Slots.tsx";
import { FlowModes } from "../components/FlowModes.tsx";
import { Storyboard } from "../components/Storyboard.tsx";
import { WalkCurrent } from "../components/WalkCurrent.tsx";
import { getCore } from "../core.ts";
import { refSyntax } from "../flows/refs.ts";
import { clampStep, keyStep, placesCallout, rememberedFormFactor, rememberFormFactor, shownWalk, splitRefs, stepWarning, walkFormFactors } from "../flows/walk.ts";
import type { Answer, Asked } from "../flows/walk.ts";
import { replaceRoute } from "../router.ts";
import type { Route } from "../router.ts";
import { wireframeTheme } from "../state/theme.ts";
import { app } from "../store.ts";
import { shellHost } from "../shell-adapter.ts";
import { treeRows } from "../screens/logic.ts";
import { ZoomControl } from "../components/ZoomControl.tsx";
import "./flows.css";
import "./walk.css";

/** stand is the walk the model alone gives, without wireframes: shown until core answers. */
function stand(flow: Flow, model: Model): WalkStep[] {
  const screens = new Map(model.screens.map((s) => [s.id, s]));
  return flow.steps.map((s, i) => ({
    number: s.number,
    text: s.text,
    screen: s.screen,
    region: s.region,
    state: s.state,
    presentation: screens.get(s.screen)?.presentation ?? "",
    next: flow.steps[i + 1]?.screen ?? "",
    branches: s.branches,
    svg: "",
  }));
}

function Walkthrough({ flow, model, step }: { flow: Flow; model: Model; step: number | undefined }) {
  const files = app.files.value;
  const offered = useMemo(() => walkFormFactors(flow, model.screens), [flow, model.screens]);
  const [picked, setPicked] = useState(() => rememberedFormFactor(offered));
  const formFactor = offered.includes(picked) ? picked : rememberedFormFactor(offered);
  const syntax = refSyntax(model.refPattern); // compiled once per pattern (refs.ts)
  const screenIds = useMemo(() => new Set(model.screens.map((s) => s.id)), [model.screens]);
  const diagnostics = app.lint.value?.diagnostics ?? [];

  // The walkthrough is drawn in the wireframe theme the gallery's switcher chose, as every wireframe is;
  // themeKey changes when, and only when, that theme does.
  const themeKey = wireframeTheme.key.value;
  const asked = useMemo<Asked>(
    () => ({ flow: flow.id, formFactor, files, theme: wireframeTheme.theme.peek() }),
    [flow.id, formFactor, files, themeKey],
  );
  const [answer, setAnswer] = useState<Answer | null>(null);
  useEffect(() => {
    if (!asked.formFactor) return;
    let live = true;
    getCore()
      .walkthrough(asked.files, asked.flow, asked.formFactor, asked.theme ?? undefined)
      .then((walk) => live && setAnswer({ asked, walk }))
      .catch((err: unknown) => live && setAnswer({ asked, error: err instanceof Error ? err.message : String(err) }));
    return () => {
      live = false;
    };
  }, [asked]);

  // Keyed by flow (FlowWalk), so any answer is this flow's: until a new one
  // arrives (another form factor, an edit) the last one stays, labelled
  // with the form factor it was drawn on.
  const shown = shownWalk(answer, asked, stand(flow, model));
  const { steps } = shown;
  const index = clampStep(step, steps.length);
  const current = steps[index - 1];
  const studio = shellHost.studio !== undefined;
  const screens = useMemo(() => new Map(model.screens.map(screen => [screen.id, screen])), [model.screens]);
  const titles = studio ? steps.map(step => splitRefs(step.text, syntax).map(part => {
    if ("text" in part) return part.text;
    const screen = screens.get(part.ref.screen);
    if (!screen) return part.ref.text;
    if (!part.ref.region) return screen.title || screen.id;
    const region = treeRows(screen.layouts[shown.formFactor] ?? screen.layout).find(row => row.region.name === part.ref.region)?.region;
    return region?.label || region?.name || part.ref.text;
  }).join("")) : undefined;
  const activeScreen = current ? screens.get(current.screen) : undefined;
  const highlightedPath = activeScreen && current?.region
    ? treeRows(activeScreen.layouts[shown.formFactor] ?? activeScreen.layout).find(row => row.region.name === current.region)?.region.path
    : undefined;
  const [beacon, setBeacon] = useState<{ key: string; x: number; y: number } | null>(null);
  const beaconKey = current?.screen + "~" + current?.state + " " + shown.formFactor + " " + highlightedPath + " " + themeKey;
  useEffect(() => {
    if (!studio || !current?.svg || !highlightedPath || shown.stale || !placesCallout({ region: current.region, state: current.state })) return;
    let live = true;
    void getCore().renderLayout(files, current.screen, shown.formFactor, asked.theme ?? undefined, current.state || undefined).then(layout => {
      const box = layout.regions.find(region => region.path === highlightedPath && region.shown);
      if (!live || !box || !(layout.width && layout.height)) return;
      setBeacon({ key: beaconKey, x: 100 * (box.x + box.w) / layout.width, y: 100 * (box.y + box.h / 2) / layout.height });
    }).catch((error: unknown) => {
      if (live) console.warn("Starboard could not place the walkthrough callout.", error);
    });
    return () => { live = false; };
  }, [studio, current?.screen, current?.region, current?.state, current?.svg, shown.formFactor, shown.stale, highlightedPath, files, asked.theme, beaconKey]);

  const go = (n: number) => replaceRoute({ name: "flowWalk", flow: flow.id, step: n });

  // An address past either end becomes the step shown.
  useEffect(() => {
    if (step !== undefined && index > 0 && step !== index) replaceRoute({ name: "flowWalk", flow: flow.id, step: index });
  }, [step, index, flow.id]);

  useEffect(() => {
    if (!studio) return;
    const stepKeys = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.target instanceof Element && event.target.closest("textarea, input, select, dialog, [contenteditable=true]"))) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const destination = keyStep(event.key, index, steps.length);
      if (destination === null || index === destination) return;
      event.preventDefault();
      replaceRoute({ name: "flowWalk", flow: flow.id, step: destination });
    };
    window.addEventListener("keydown", stepKeys);
    return () => window.removeEventListener("keydown", stepKeys);
  }, [studio, index, steps.length, flow.id]);

  const choose = (ff: string) => {
    rememberFormFactor(ff);
    setPicked(ff);
  };

  return (
    <>
      <div class="flow-edit__head">
        <h1>{flow.title || flow.id}</h1>
        <FlowModes flow={flow.id} current="walk" />
        {offered.length > 0 ? (
          <label class="walk__select">
            Form factor
            <select value={formFactor} onChange={(e) => choose((e.currentTarget as HTMLSelectElement).value)}>
              {offered.map((ff) => (
                <option key={ff} value={ff}>
                  {ff}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {offered.length > 0 ? <ZoomControl /> : null}
      </div>
      {offered.length === 0 && steps.length > 0 ? (
        <p class="view__note">None of this flow's steps names a screen with a form factor, so there are no wireframes to show.</p>
      ) : null}
      {!current ? (
        <p class="view__note">This flow has no numbered steps yet. Add them under "## Steps" in Edit.</p>
      ) : (
        <>
          <p class="visually-hidden" aria-live="polite" aria-atomic="true">
            {`Step ${index} of ${steps.length}: ${current.screen || "no screen"}`}
          </p>
          <Storyboard steps={steps} titles={titles} current={index} go={go} />
          <WalkCurrent
            step={current}
            title={titles?.[index - 1]}
            beacon={beacon?.key === beaconKey && !shown.stale ? beacon : undefined}
            index={index}
            count={steps.length}
            formFactor={shown.formFactor}
            stale={shown.stale}
            syntax={syntax}
            registered={screenIds.has(current.screen)}
            known={(id) => screenIds.has(id)}
            drawn={shown.drawn || !formFactor}
            error={shown.error}
            warning={stepWarning(diagnostics, flow, current.number)}
            nextUnnamed={index < steps.length && !steps[index]?.screen}
            go={go}
          />
        </>
      )}
    </>
  );
}

export function FlowWalk({ route }: { route: Route }) {
  const model = app.model.value;
  const id = route.name === "flowWalk" ? route.flow : "";
  const step = route.name === "flowWalk" ? route.step : undefined;
  const flow = model?.flows.find((f) => f.id === id);
  const diagnostics = app.lint.value?.diagnostics;
  const errors = useMemo(() => errorsByFile(diagnostics ?? []), [diagnostics]);
  return (
    <div class="flows">
      <InSidebar>
        <FlowList flows={model?.flows ?? []} current={id} errors={errors} model={model} />
      </InSidebar>
      <main id="main" class="flow-edit walk">
        {!model ? (
          <p class="view__note">Reading the project…</p>
        ) : !flow ? (
          <>
            <h1>Flows</h1>
            <p class="view__note">There is no flow {id} in this project.</p>
          </>
        ) : (
          <Walkthrough key={flow.id} flow={flow} model={model} step={step} />
        )}
      </main>
    </div>
  );
}
