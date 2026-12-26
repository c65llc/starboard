// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen editor (#/screens/<id>): the library of widgets and region
// kinds in the sidebar (dragged onto the canvas, or added with Enter), the
// screen picker (Mod+P) and a tab per form factor with its wireframe and references, the
// Source tab, the lint panel, and beside them the region tree and the
// inspector. Every change is an edit through core (src/screens/editor.ts),
// so what lands on disk is core's formatted output. When screens.yaml does
// not parse, the view says where and opens the Source tab to mend it. In
// the VS Code panel (host kind "vscode") there is no Source tab: the
// editor is where text is edited, so the panel has no raw-text write.

import { useEffect, useMemo, useState } from "preact/hooks";
import type { EditOp, Model, Screen } from "@c65llc/starboard-core";

import { dryEdit } from "../core.ts";
import { Canvas } from "../components/Canvas.tsx";
import { Icon } from "../components/icons.tsx";
import { Inspector } from "../components/Inspector.tsx";
import { NewScreen } from "../components/NewScreen.tsx";
import { RegionTree } from "../components/RegionTree.tsx";
import { focusLibrarySearch, Library } from "../components/Library.tsx";
import { ScreenPicker } from "../components/ScreenPicker.tsx";
import { ScreenRefs } from "../components/ScreenRefs.tsx";
import { ScreenDraftBar } from "../components/ScreenDraftBar.tsx";
import { SourceEditor } from "../components/SourceEditor.tsx";
import { Wireframe } from "../components/Wireframe.tsx";
import { InInspector, InSidebar } from "../components/Slots.tsx";
import { tabId, Toolbar } from "../components/Toolbar.tsx";
import type { TabSpec } from "../components/Toolbar.tsx";
import { ZoomControl } from "../components/ZoomControl.tsx";
import { wireframeZoom } from "../zoom.ts";
import { hrefFor } from "../router.ts";
import type { Route } from "../router.ts";
import { chosen, chosenState, formFactorOf, openWidgetDefinition, stateOf, pickerOpen, registryPath, run, saveStatus, screenShown, selectRegion, sourceLine, tab } from "../screens/editor.ts";
import { useTransitions } from "../screens/transitions.ts";
import { undoKeys, undoKeysOnBody } from "../screens/undo-keys.ts";
import { canRedo, canUndo, edit, recorded, redo, redoLabel, undo, undoLabel } from "../screens/history.ts";
import { titleFrom } from "../screens/naming.ts";
import { brokenRegistry, filterTreeRows, findRegion, hiddenRows, NO_FORM_FACTOR, insertAt, layoutSourceValue, moveTarget, regionName, screensWithErrors, treeRows, uniqueName } from "../screens/logic.ts";
import type { TreeRow } from "../screens/logic.ts";
import { namedRegions } from "../screens/properties.ts";
import { rulingsLeft } from "../screens/screen-uses.ts";
import { applicableDraft, saveScreenDraft, screenDraft, stageScreenProperty } from "../screens/studio-draft.ts";
import { app } from "../store.ts";
import { shellHost } from "../shell-adapter.ts";
import { menuTitle } from "../undo-steps.ts";
import { LintPanel } from "./LintPanel.tsx";
import "./screens.css";
import "./canvas.css";
import "./inspector.css";

const PANEL = "screen-panel";

/** isMod is the platform's command key alone with key: Cmd on macOS, Ctrl elsewhere (either is taken). */
const isMod = (e: KeyboardEvent, key: string) => (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === key;

/** The region tree, its buttons and the inspector, for one screen on one form factor. */
/** StatePicker chooses the state s's wireframe is drawn in; a screen with fewer than two states has nothing to choose. */
function StatePicker({ screen }: { screen: Screen }) {
  if (screen.states.length < 2) return null;
  return (
    <label class="screens__state">
      State
      <select
        value={stateOf(screen) || screen.states[0]}
        onChange={(e) => {
          chosenState.value = { screen: screen.id, state: (e.currentTarget as HTMLSelectElement).value };
        }}
      >
        {screen.states.map((state, i) => (
          <option key={state} value={state}>
            {i === 0 ? `${state} (opens in)` : state}
          </option>
        ))}
      </select>
    </label>
  );
}

/** PlayLink starts Play on s. */
function PlayLink({ screen }: { screen: Screen }) {
  return (
    <a class="button button--small screens__play" href={hrefFor({ name: "play", screen: screen.id })}>
      Play
    </a>
  );
}

/** shownState is the state s is drawn in: the one chosen, else the first, which it opens in; "" when it has none. */
const shownState = (s: Screen): string => stateOf(s) || (s.states[0] ?? "");

/** HiddenHere says why the region selected is not on the canvas, when the state chosen does not have it, with the way to one that does. */
function HiddenHere({ screen, region, state }: { screen: Screen; region: { name: string; states: readonly string[] } | undefined; state: string }) {
  if (!region) return null;
  const other = region.states[0];
  return (
    <p class="screens__hidden" role="status">
      {region.name} is not shown in {state}.{" "}
      {other !== undefined ? (
        <button type="button" class="button button--small" onClick={() => { chosenState.value = { screen: screen.id, state: other }; }}>
          Show {other}
        </button>
      ) : null}
    </p>
  );
}

function Aside({ screen, formFactor, model, outline, setInvalidDestination }: {
  screen: Screen;
  formFactor: string;
  model: Model;
  outline?: boolean;
  setInvalidDestination: (invalid: boolean) => void;
}) {
  const studio = outline !== undefined;
  const [inspector, setInspector] = useState<"Properties" | "Code & Links" | "History">("Properties");
  const [filter, setFilter] = useState("");
  const [preview, setPreview] = useState(false);
  const draft = studio ? screenDraft.value : null;
  const draftTitle = draft?.ops.find(op => op.screen === screen.id && op.path === "" && op.key === "title")?.value;
  const files = app.files.value;
  const transitions = useTransitions(files);
  const previewFiles = applicableDraft(draft, files)?.files ?? files;
  useEffect(() => {
    if (!studio) return;
    const shortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !event.metaKey || event.altKey || event.key.toLowerCase() !== "s") return;
      const field = document.activeElement;
      if (field instanceof HTMLElement && field.matches(".inspector :is(input, textarea):not([data-live-draft])")) field.blur();
      if (!screenDraft.value) return;
      event.preventDefault();
      if (event.shiftKey) setPreview(true);
      else void saveScreenDraft();
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [studio]);
  const override = formFactor in screen.layouts;
  const layout = override ? (screen.layouts[formFactor] ?? []) : screen.layout;
  const root = override ? `layouts.${formFactor}` : "";
  const rows = useMemo(() => treeRows(layout), [layout]);
  const sel = app.selection.value;
  const selectedPath = sel.screen === screen.id ? sel.region : undefined;
  const region = selectedPath ? findRegion(layout, selectedPath) : null;
  const selectedRow = rows.find((r) => r.region.path === selectedPath);

  const move = async (row: TreeRow, by: -1 | 1): Promise<boolean> => {
    const to = moveTarget(row, by);
    if (!to) return false;
    return keepSelectionUnlessSaved(to.path, [
      { op: "moveRegion", screen: screen.id, path: row.region.path, index: to.index },
    ]);
  };
  /** keepSelectionUnlessSaved selects path, runs ops, and puts the selection back if they were not saved. */
  const keepSelectionUnlessSaved = async (path: string, ops: EditOp[]): Promise<boolean> => {
    const before = app.selection.value;
    selectRegion(screen.id, path);
    const outcome = await edit(ops, { before, after: { screen: screen.id, region: path } });
    const saved = outcome === "saved" || outcome === "pending";
    if (!saved && app.selection.value.screen === screen.id && app.selection.value.region === path) {
      app.selection.value = before;
    }
    return saved;
  };
  const add = () => {
    const name = uniqueName([screen.layout, ...Object.values(screen.layouts)], "region");
    const { into, index, path } = insertAt(rows, selectedRow, root, layout.length);
    void keepSelectionUnlessSaved(path, [
      { op: "insertRegion", screen: screen.id, path: into, index, value: { region: name, kind: "text" } },
    ]);
  };
  const remove = () => {
    if (!region || !selectedRow?.movable) return;
    const before = app.selection.value;
    selectRegion(screen.id);
    void edit([{ op: "removeRegion", screen: screen.id, path: region.path }], { before });
  };
  /** renameRegion names the region at path to, in every layout and flow that names it, and says what followed and what did not. */
  const renameRegion = async (path: string, to: string) => {
    const from = findRegion(layout, path)?.name ?? "";
    const flowsBefore = model.flows.map((flow) => [flow.file, app.files.peek()[flow.file]] as const);
    // Another layout may have a region called to, which this one then stands for: only this layout's changes.
    const isShared = [screen.layout, ...Object.values(screen.layouts)].some((each) => namedRegions(each).includes(to));
    const outcome = await edit([isShared ? { op: "set", screen: screen.id, path, key: "region", value: to } : { op: "renameRegion", screen: screen.id, path, to }]);
    if ((outcome !== "saved" && outcome !== "pending") || from === "") return;
    const flows = flowsBefore.filter(([file, text]) => app.files.peek()[file] !== text).length;
    const cited = model.rulings?.filter((ruling) => ruling.cites.some((cite) => cite.screen === screen.id && cite.regions?.includes(from))).length ?? 0;
    saveStatus.value = [`Renamed ${from} to ${to}.`, flows > 0 ? `${flows === 1 ? "1 flow" : `${flows} flows`} updated.` : "", isShared ? "" : rulingsLeft(cited, `#${from}`)].filter(Boolean).join(" ");
  };
  const state = shownState(screen);
  const unseen = useMemo(() => hiddenRows(rows, state), [rows, state]);
  const label = `Layout · ${formFactor}${override ? "" : " (default layout)"}`;
  const visible = filterTreeRows(rows, studio ? filter : "");
  const tree = (
    <div class={studio ? "studio-outline" : undefined}>
      {studio ? <label class="field studio-outline__filter">
        <span class="visually-hidden">Filter nodes</span>
        <input type="search" placeholder="Filter nodes…" value={filter} onInput={event => setFilter(event.currentTarget.value)} />
      </label> : null}
      <div class="screens__aside-head">
        <h2 class="screens__aside-title">{label}</h2>
        <div class="screens__tree-actions" role="toolbar" aria-label="Layout">
          <button type="button" class="tb-btn tb-btn--small" aria-label="Add region" title="Add region" onClick={add}>
            <Icon name="plus" />
          </button>
          <button
            type="button"
            class="tb-btn tb-btn--small"
            aria-label={`Remove${region ? ` ${regionName(region)}` : ""}`}
            title="Remove region"
            disabled={!selectedRow?.movable}
            onClick={remove}
          >
            <Icon name="minus" />
          </button>
          <button
            type="button"
            class="tb-btn tb-btn--small"
            aria-label="Move up"
            title="Move up"
            disabled={!selectedRow || !moveTarget(selectedRow, -1)}
            onClick={() => selectedRow && void move(selectedRow, -1)}
          >
            <Icon name="up" />
          </button>
          <button
            type="button"
            class="tb-btn tb-btn--small"
            aria-label="Move down"
            title="Move down"
            disabled={!selectedRow || !moveTarget(selectedRow, 1)}
            onClick={() => selectedRow && void move(selectedRow, 1)}
          >
            <Icon name="down" />
          </button>
        </div>
      </div>
      {filter.trim() && !visible.length
        ? <p class="region-tree__empty">No nodes match this filter.</p>
        : <RegionTree label={label} rows={visible} unseen={unseen} state={state} selected={selectedPath} onSelect={path => selectRegion(screen.id, path)} onMove={move} />}
    </div>
  );
  return (
    <aside class="screens__aside" aria-label="Inspector" onKeyDown={undoKeys}>
      {studio ? outline ? <InSidebar>{tree}</InSidebar> : null : tree}
      {studio ? (
        <div class="segmented studio-inspector__navigation" role="group" aria-label="Inspector views">
          {(["Properties", "Code & Links", "History"] as const).map(view => (
            <button key={view} type="button" aria-pressed={inspector === view} onClick={() => setInspector(view)}>{view}</button>
          ))}
        </div>
      ) : null}
      {studio && inspector === "Code & Links" ? <ScreenRefs screen={screen} flows={model.flows} rulings={model.rulings} /> : null}
      {studio && inspector === "History" ? (
        <section class="studio-inspector__history" aria-label="Edit history">
          <button type="button" class="button" disabled={draft !== null || !canUndo.value} onClick={() => void undo()}>{menuTitle("undo", undoLabel.value)}</button>
          <button type="button" class="button" disabled={draft !== null || !canRedo.value} onClick={() => void redo()}>{menuTitle("redo", redoLabel.value)}</button>
          <p>History for this editing session.</p>
        </section>
      ) : null}
      <fieldset class={studio ? "studio-inspector__properties" : "studio-inspector__properties studio-inspector__properties--inline"}
        hidden={studio && inspector !== "Properties"} disabled={draft?.phase === "saving"} aria-label="Properties">
      {studio ? <p class="studio-layout-scope">{override ? "Override for " + formFactor : "Shared Layout · default"}</p> : null}
      {override ? <button type="button" class="button button--small" onClick={() => {
        const before = app.selection.value;
        selectRegion(screen.id);
        void edit([{ op: "set", screen: screen.id, path: "", key: `layouts.${formFactor}`, value: null }], { before, after: { screen: screen.id } }).then((outcome) => {
          if (outcome === "saved" || outcome === "pending") saveStatus.value = `The layout made for ${formFactor} was removed, and it shows the shared one. Undo brings it back.`;
        });
      }}>Use shared layout for {formFactor}</button> : null}

      <Inspector
        onInvalidDestination={setInvalidDestination}
        model={model}
        transitions={transitions}
        screen={screen}
        screenTitleDraft={typeof draftTitle === "string" ? draftTitle : undefined}
        region={region}
        kinds={model.kinds}
        presentations={model.presentations}
        screenIds={model.screens.map((s) => s.id)}
        widgetIds={model.widgets.map(widget => widget.id)}
        editWidget={openWidgetDefinition}
        bases={new Map(model.widgets.filter((w) => w.base).map((w) => [w.id, w.base]))}
        sourceVersion={previewFiles}
        liveDraft={studio}
        previewSource={async (path, key, valueSource) => { await dryEdit(previewFiles, [{ op: "set", screen: screen.id, path, key, valueSource }]); }}
        setSource={(path, key, valueSource) => {
          const op = { op: "set", screen: screen.id, path, key, valueSource } as const;
          return studio ? stageScreenProperty(op) : edit([op]);
        }}
        createScreen={(id: string, path: string) => {
          const prefix = id.slice(0, Math.max(0, id.lastIndexOf(".")));
          return edit([
            { op: "addScreen", value: {
              id,
              title: titleFrom(id),
              area: model.areas.includes(prefix) ? prefix : screen.area,
              presentation: model.presentations.includes("push") ? "push" : (model.presentations[0] ?? ""),
              status: "proposed",
            } },
            { op: "set", screen: screen.id, path, key: "to", value: id },
          ]);
        }}
        renameRegion={renameRegion}
        set={(path, key, value) => {
          const op = { op: "set", screen: screen.id, path, key, value } as const;
          return studio ? stageScreenProperty(op) : edit([op]);
        }}
      />
      </fieldset>
      {studio ? null : <ScreenRefs screen={screen} flows={model.flows} rulings={model.rulings} />}
      {studio ? <ScreenDraftBar files={files} preview={preview} setPreview={setPreview} /> : null}
    </aside>
  );
}

export function Screens({ route }: { route: Route }) {
  const [invalidDestination, setInvalidDestination] = useState(false);
  const studio = shellHost.studio !== undefined;
  const savedFiles = app.files.value;
  const draft = studio ? screenDraft.value : null;
  const layoutLocked = draft !== null;
  const preview = applicableDraft(draft, savedFiles);
  const model = preview?.model ?? app.model.value;
  const lint = app.lint.value;
  const files = preview?.files ?? savedFiles;
  const reg = registryPath.value;
  const diagnostics = lint?.diagnostics ?? [];
  const screens = model?.screens ?? [];
  const wanted = route.name === "screens" ? route.screen : undefined;
  const screen = wanted === undefined ? screens[0] : screens.find((s) => s.id === wanted);
  const broken = brokenRegistry(model, diagnostics, reg);

  const withErrors = useMemo(() => screensWithErrors(diagnostics, screens), [diagnostics, screens]);

  // The status line speaks of the screen it was said on.
  const shownId = screen?.id;
  useEffect(() => {
    screenShown(shownId);
  }, [shownId]);

  const formFactor = screen ? formFactorOf(screen) : "";
  const state = screen ? stateOf(screen) : "";
  const sel = app.selection.value;
  const hasOwn = screen ? formFactor in screen.layouts : false;
  const shownLayout = screen ? (hasOwn ? (screen.layouts[formFactor] ?? []) : screen.layout) : [];
  const selectedHere = screen && sel.screen === screen.id && sel.region ? hiddenRows(treeRows(shownLayout), shownState(screen)).get(sel.region) : undefined;
  const hasSource = app.host.value?.kind !== "vscode";
  const showSource = hasSource && (tab.value === "source" || !screen);
  const [navigatorView, setNavigatorView] = useState<"Outline" | "Insert">("Outline");
  const [split, setSplit] = useState(false);
  const zoom = wireframeZoom.value;
  const canSplit = studio && (screen?.formFactors.length ?? 0) > 1;
  const activeSplit = canSplit && split && !showSource;
  const outline = studio && navigatorView === "Outline" && Boolean(screen) && !showSource && !activeSplit;
  const tabs: TabSpec[] = [
    ...(screen?.formFactors ?? []).map((ff) => ({ id: `ff-${ff}`, label: ff in (screen?.layouts ?? {}) ? `${ff} · override` : ff })),
    ...(canSplit ? [{ id: "split", label: "Split", kind: "view" as const }] : []),
    ...(hasSource ? [{ id: "source", label: studio ? "Source YAML" : "Source", kind: "view" as const }] : []),
  ];
  const current = showSource ? "source" : activeSplit ? "split" : `ff-${formFactor}`;
  const onTab = (id: string) => {
    setSplit(id === "split");
    if (id === "split") {
      tab.value = "layout";
      return;
    }
    if (id === "source") {
      // Where the layout was, so what was selected is what the source opens on.
      sourceLine.value = (sel.screen === screen?.id && sel.region ? findRegion(shownLayout, sel.region)?.line : undefined) ?? screen?.line ?? null;
      tab.value = "source";
      return;
    }
    tab.value = "layout";
    if (screen) chosen.value = { screen: screen.id, formFactor: id.slice("ff-".length) };
  };
  const override =
    screen && !showSource && !activeSplit && formFactor && formFactor !== screen.formFactors[0] && !(formFactor in screen.layouts)
      ? {
          formFactor,
          run: () =>
            void edit([{ op: "set", screen: screen.id, path: "", key: `layouts.${formFactor}`, valueSource: layoutSourceValue(screen.layout) }]),
        }
      : undefined;

  useEffect(() => {
    document.addEventListener("keydown", undoKeysOnBody);
    return () => document.removeEventListener("keydown", undoKeysOnBody);
  }, []);
  // Mod+P opens the screen picker; Mod+F, from the layout (not the Source tab, whose editor has its own find), the library's search.
  const hasModel = model !== null && model !== undefined;
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (studio && !e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey &&
        !(e.target instanceof Element && e.target.closest("input, textarea, select, button, [contenteditable=true]"))) {
        const key = e.key.toLowerCase();
        const factor = screen?.formFactors[Number(key) - 1];
        if (key === "f" && !showSource) {
          wireframeZoom.value = undefined;
          e.preventDefault();
        } else if (key === "i") {
          setNavigatorView("Insert");
          e.preventDefault();
        } else if ((key === "y" && hasSource) || (key === "4" && canSplit) || factor) {
          onTab(key === "y" ? "source" : key === "4" && canSplit ? "split" : "ff-" + factor);
          e.preventDefault();
        }
      }
      if (isMod(e, "p") && hasModel && !shellHost.studio) {
        e.preventDefault();
        pickerOpen.value = true;
      } else if (isMod(e, "f") && !showSource && !(e.target instanceof Element && e.target.closest(".cm-editor"))) {
        if (focusLibrarySearch()) e.preventDefault();
      }
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [hasModel, showSource, studio, screen, canSplit, hasSource]);
  // The picker is about this view: it does not stay open behind another.
  useEffect(() => () => void (pickerOpen.value = false), []);
  const contract = model?.design?.ok ? files[model.design.contract] : undefined;
  const toolbar = (
        <Toolbar
          picker={<ScreenPicker screens={screens} current={screen} withErrors={withErrors} canAdd={model !== null && !broken} />}
          tabs={tabs}
          current={current}
          panel={PANEL}
          onTab={onTab}
          override={override}
          history={{ canUndo: !layoutLocked && canUndo.value, canRedo: !layoutLocked && canRedo.value, undo: () => void undo(), redo: () => void redo() }}
          status={invalidDestination ? "Destination not saved · check Navigates to" : saveStatus.value}
          design={model?.design}
          viewportControls={studio && screen && !showSource && !activeSplit ? (
            <div class="studio-viewport__zoom">
              <PlayLink screen={screen} />
              <StatePicker screen={screen} />
              <ZoomControl />
            </div>
          ) : undefined}
          onSay={(text) => {
            saveStatus.value = text;
          }}
        />
  );
  return (
    <div class="screens" data-studio-factor={studio ? formFactor : undefined} onKeyDown={undoKeys}>
      <InSidebar>
        {studio && screen && !showSource && !activeSplit ? (
          <div class="segmented studio-outline__navigation" role="group" aria-label="Screen navigator">
            {(["Outline", "Insert"] as const).map(view => (
              <button key={view} type="button" aria-pressed={navigatorView === view} onClick={() => setNavigatorView(view)}>{view}</button>
            ))}
          </div>
        ) : null}
        {outline ? null : model && !broken ? (
          <Library
            editWidget={openWidgetDefinition}
            kinds={model.kinds}
            widgets={model.widgets}
            contract={contract}
            files={files}
            contractHash={model.design?.hash}
            onViewKeys={undoKeys}
          />
        ) : (
          <p class="library__empty library__empty--alone">{broken ? "The library opens once screens.yaml parses." : "Reading the project…"}</p>
        )}
      </InSidebar>
      {model && !broken ? <NewScreen model={model} button={false} /> : null}
      <main id="main" class="screens__main">
        <h1 class="visually-hidden">{screen ? screen.title || screen.id : "Screens"}</h1>
        {studio ? null : toolbar}
        <div class="screens__notes">
                    {broken ? (
            <p class="alert" role="alert">
              screens.yaml does not parse: {broken.message}
              {broken.line ? ` (line ${broken.line})` : ""}.{" "}
              {hasSource ? "Fix it in the Source tab below, then save." : `Fix ${reg} in the editor, then save.`}
            </p>
          ) : !model ? (
            <p class="screens__note">Reading the project…</p>
          ) : wanted !== undefined && !screen ? (
            <p class="screens__note">There is no screen {wanted} in screens.yaml.</p>
          ) : screens.length === 0 ? (
            <p class="screens__note">No screens yet: add one with New screen… in the screen picker or the project menu.</p>
          ) : null}
        </div>
        <div class="screens__panel" id={PANEL} role="tabpanel" aria-labelledby={tabId(current)}>
          {showSource ? (
            <SourceEditor
              path={reg}
              text={files[reg] ?? ""}
              editable={broken !== undefined && !layoutLocked}
              description={studio ? "Read-only schema view. Edit the layout visually or open the file in your editor." : undefined}
              onSave={(text) => void run(recorded("Edit Source", (onChange) => app.applyChanges({ [reg]: text }, onChange)))}
            />
          ) : screen && activeSplit ? (
            <div class="studio-split" aria-label="Form factor previews">
              <StatePicker screen={screen} />
              {screen.formFactors.map(factor => <Wireframe key={factor} files={files} screen={screen.id} formFactor={factor} state={state} />)}
            </div>
          ) : screen ? (
            <div class="screens__canvas">
              {studio ? null : (
                <div class="screens__state-bar">
                  <StatePicker screen={screen} />
                  <PlayLink screen={screen} />
                  <ZoomControl />
                </div>
              )}
              <HiddenHere screen={screen} region={selectedHere} state={shownState(screen)} />
              {formFactor ? (
                <Canvas
                  files={files}
                  document={screen}
                  target={{ screen: screen.id }}
                  formFactor={formFactor}
                  state={state}
                  root={hasOwn ? `layouts.${formFactor}` : ""}
                  layout={shownLayout}
                  zoom={zoom}
                  selected={sel.screen === screen.id ? sel.region : undefined}
                  onSelect={(path) => selectRegion(screen.id, path)}
                  onLabel={studio ? (path, label) => void stageScreenProperty({ op: "set", screen: screen.id, path, key: "label", value: label }) : undefined}
                />
              ) : (
                <p class="screens__note">{NO_FORM_FACTOR}</p>
              )}
            </div>
          ) : null}
        </div>
        {studio ? <div class="studio-viewport">{toolbar}</div> : null}
        <LintPanel />
      </main>
      {screen && model && !showSource ? (
        <InInspector>
          <Aside setInvalidDestination={setInvalidDestination} screen={screen} formFactor={formFactor} model={model} {...(studio ? { outline } : {})} />
        </InInspector>
      ) : null}
    </div>
  );
}
