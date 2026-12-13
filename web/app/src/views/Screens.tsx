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

import { useEffect, useMemo } from "preact/hooks";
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
import { SourceEditor } from "../components/SourceEditor.tsx";
import { InInspector, InSidebar } from "../components/Slots.tsx";
import { tabId, Toolbar } from "../components/Toolbar.tsx";
import type { TabSpec } from "../components/Toolbar.tsx";
import type { Route } from "../router.ts";
import { canvasFocus, chosen, formFactorOf, pickerOpen, registryPath, run, saveStatus, screenShown, selectRegion, tab } from "../screens/editor.ts";
import { canRedo, canUndo, edit, editsRunning, redo, undo, undoKey } from "../screens/history.ts";
import { brokenRegistry, findRegion, NO_FORM_FACTOR, insertAt, layoutSourceValue, moveTarget, regionName, screensWithErrors, treeRows, uniqueName } from "../screens/logic.ts";
import type { TreeRow } from "../screens/logic.ts";
import { app } from "../store.ts";
import { LintPanel } from "./LintPanel.tsx";
import "./screens.css";
import "./canvas.css";
import "./inspector.css";

const PANEL = "screen-panel";

/**
 * undoKeys runs Mod+Z and its redo keys for the view. From the canvas,
 * focus goes back to the canvas, on the selection the step restores, once
 * it is drawn: the option that held it may be gone (an undone insert) or
 * name another region.
 */
function undoKeys(e: KeyboardEvent): void {
  const what = undoKey(e);
  if (!what || !(editsRunning() || (what === "undo" ? canUndo.value : canRedo.value))) return;
  e.preventDefault();
  const active = document.activeElement;
  const fromCanvas = active instanceof Element && active.closest(".canvas__layer") !== null;
  void (what === "undo" ? undo() : redo()).then((outcome) => {
    if (!fromCanvas || (outcome !== "saved" && outcome !== "pending")) return;
    const sel = app.selection.value;
    if (sel.screen !== undefined) canvasFocus.value = sel.region !== undefined ? { screen: sel.screen, path: sel.region } : { screen: sel.screen };
  });
}

/** isMod is the platform's command key alone with key: Cmd on macOS, Ctrl elsewhere (either is taken). */
const isMod = (e: KeyboardEvent, key: string) => (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === key;

/** undoKeysOnBody hears the undo keys when nothing has focus (the focused control went away): they still undo. */
function undoKeysOnBody(e: KeyboardEvent): void {
  if (e.target === document.body || e.target === document.documentElement) undoKeys(e);
}

/** The region tree, its buttons and the inspector, for one screen on one form factor. */
function Aside({ screen, formFactor, model }: { screen: Screen; formFactor: string; model: Model }) {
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
  const label = `Layout · ${formFactor}${override ? "" : " (default layout)"}`;
  return (
    <aside class="screens__aside" aria-label="Inspector" onKeyDown={undoKeys}>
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
      <RegionTree
        label={label}
        rows={rows}
        selected={selectedPath}
        onSelect={(path) => selectRegion(screen.id, path)}
        onMove={move}
      />
      {override ? <button type="button" class="button button--small" onClick={() => {
        const before = app.selection.value;
        selectRegion(screen.id);
        void edit([{ op: "set", screen: screen.id, path: "", key: `layouts.${formFactor}`, value: null }], { before, after: { screen: screen.id } });
      }}>Use shared layout for {formFactor}</button> : null}

      <Inspector
        screen={screen}
        region={region}
        kinds={model.kinds}
        presentations={model.presentations}
        screenIds={model.screens.map((s) => s.id)}
        bases={new Map(model.widgets.filter((w) => w.base).map((w) => [w.id, w.base]))}
        sourceVersion={app.files.value}
        previewSource={async (path, key, valueSource) => { await dryEdit(app.files.value, [{ op: "set", screen: screen.id, path, key, valueSource }]); }}
        setSource={(path, key, valueSource) => void edit([{ op: "set", screen: screen.id, path, key, valueSource }])}
        set={(path, key, value) => void edit([{ op: "set", screen: screen.id, path, key, value }])}
      />
    </aside>
  );
}

export function Screens({ route }: { route: Route }) {
  const model = app.model.value;
  const lint = app.lint.value;
  const files = app.files.value;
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
  const sel = app.selection.value;
  const hasOwn = screen ? formFactor in screen.layouts : false;
  const shownLayout = screen ? (hasOwn ? (screen.layouts[formFactor] ?? []) : screen.layout) : [];
  const hasSource = app.host.value?.kind !== "vscode";
  const showSource = hasSource && (tab.value === "source" || !screen);
  const tabs: TabSpec[] = [
    ...(screen?.formFactors ?? []).map((ff) => ({ id: `ff-${ff}`, label: ff in (screen?.layouts ?? {}) ? `${ff} · override` : ff })),
    ...(hasSource ? [{ id: "source", label: "Source" }] : []),
  ];
  const current = showSource ? "source" : `ff-${formFactor}`;
  const onTab = (id: string) => {
    if (id === "source") {
      tab.value = "source";
      return;
    }
    tab.value = "layout";
    if (screen) chosen.value = { screen: screen.id, formFactor: id.slice("ff-".length) };
  };
  const override =
    screen && !showSource && formFactor && !(formFactor in screen.layouts)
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
      if (isMod(e, "p") && hasModel) {
        e.preventDefault();
        pickerOpen.value = true;
      } else if (isMod(e, "f") && !showSource && !(e.target instanceof Element && e.target.closest(".cm-editor"))) {
        if (focusLibrarySearch()) e.preventDefault();
      }
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [hasModel, showSource]);
  // The picker is about this view: it does not stay open behind another.
  useEffect(() => () => void (pickerOpen.value = false), []);
  const contract = model?.design?.ok ? files[model.design.contract] : undefined;
  return (
    <div class="screens" onKeyDown={undoKeys}>
      <InSidebar>
        {model && !broken ? (
          <Library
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
        <Toolbar
          picker={<ScreenPicker screens={screens} current={screen} withErrors={withErrors} canAdd={model !== null && !broken} />}
          tabs={tabs}
          current={current}
          panel={PANEL}
          onTab={onTab}
          override={override}
          history={{ canUndo: canUndo.value, canRedo: canRedo.value, undo: () => void undo(), redo: () => void redo() }}
          status={saveStatus.value}
          design={model?.design}
          onSay={(text) => {
            saveStatus.value = text;
          }}
        />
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
              editable={broken !== undefined}
              onSave={(text) => void run(app.applyChanges({ [reg]: text }))}
            />
          ) : screen ? (
            <div class="screens__canvas">
              {formFactor ? (
                <Canvas
                  files={files}
                  document={screen}
                target={{ screen: screen.id }}
                  formFactor={formFactor}
                  root={hasOwn ? `layouts.${formFactor}` : ""}
                  layout={shownLayout}
                  selected={sel.screen === screen.id ? sel.region : undefined}
                  onSelect={(path) => selectRegion(screen.id, path)}
                />
              ) : (
                <p class="screens__note">{NO_FORM_FACTOR}</p>
              )}
              <ScreenRefs screen={screen} flows={model?.flows ?? []} />
            </div>
          ) : null}
        </div>
        <LintPanel />
      </main>
      {screen && model && !showSource ? (
        <InInspector>
          <Aside screen={screen} formFactor={formFactor} model={model} />
        </InInspector>
      ) : null}
    </div>
  );
}
