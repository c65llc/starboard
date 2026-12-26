// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { useEffect, useMemo, useState } from "preact/hooks";
import type { EditOp, Files, Widget } from "@c65llc/starboard-core";

import { Canvas } from "../components/Canvas.tsx";
import { Icon } from "../components/icons.tsx";
import { Inspector } from "../components/Inspector.tsx";
import { focusLibrarySearch, Library } from "../components/Library.tsx";
import { RemoveWidget } from "../components/RemoveWidget.tsx";
import { RegionTree } from "../components/RegionTree.tsx";
import { InInspector, InSidebar } from "../components/Slots.tsx";
import { ZoomControl } from "../components/ZoomControl.tsx";
import { wireframeZoom } from "../zoom.ts";
import { tabId, Toolbar } from "../components/Toolbar.tsx";
import { dryEdit, getCore } from "../core.ts";
import type { Route } from "../router.ts";
import { canvasPort, documentShown, openWidgetDefinition, pickerOpen, returnToScreens, saveStatus } from "../screens/editor.ts";
import { canRedo, canUndo, edit, redo, undo } from "../screens/history.ts";
import { findRegion, moveTarget, regionName, treeRows } from "../screens/logic.ts";
import { sameTarget, targetSelection } from "../screens/target.ts";
import { useTransitions } from "../screens/transitions.ts";
import { undoKeys, undoKeysOnBody } from "../screens/undo-keys.ts";
import { wireframeTheme } from "../state/theme.ts";
import { app } from "../store.ts";
import { LintPanel } from "./LintPanel.tsx";
import "./screens.css";
import "./canvas.css";
import "./inspector.css";

/** Base definitions have a real preview and inspectable tree, without editable canvas controls. */
function InheritedPreview({ files, widget }: { files: Files; widget: Widget }) {
  const [drawing, setDrawing] = useState<{ id: string; src?: string; error?: string }>();
  const themeKey = wireframeTheme.key.value;
  useEffect(() => {
    let current = true;
    void getCore().renderWidget(files, widget.id, wireframeTheme.theme.peek() ?? undefined).then(svg => {
      if (current) setDrawing({ id: widget.id, src: `data:image/svg+xml,${encodeURIComponent(svg)}` });
    }, (error: unknown) => {
      if (current) setDrawing({ id: widget.id, error: error instanceof Error ? error.message : String(error) });
    });
    return () => { current = false; };
  }, [files, widget.id, themeKey]);
  const shown = drawing?.id === widget.id ? drawing : undefined;
  return <figure class="canvas">
    {shown?.src ? <img class="canvas__image" src={shown.src} alt={`Wireframe of inherited widget ${widget.id}`} />
      : shown?.error ? <p role="alert">The preview could not be drawn: {shown.error}. Check the linked design and reopen the project.</p> : <p>Drawing the wireframe…</p>}
    <figcaption>Inherited from {widget.base} · read-only</figcaption>
  </figure>;
}

/** The shared definition editor; widgets have one root and no invented form-factor layouts. */
export function Widgets({ route }: { route: Route }) {
  const [invalidDestination, setInvalidDestination] = useState(false);
  const model = app.model.value;
  const files = app.files.value;
  const transitions = useTransitions(files);
  const wanted = route.name === "widgets" ? route.widget : "";
  const widget = model?.widgets.find(w => w.id === wanted);
  const selection = app.selection.value;
  const target = { widget: wanted };
  const selected = sameTarget(selection, target) ? selection.region : undefined;
  const inherited = !!widget?.base;
  const rows = useMemo(() => treeRows(widget?.layout ?? []).map(row => ({ ...row, movable: row.movable && !inherited && (row.region.path !== "layout[0]" || (widget?.layout.length ?? 0) > 1) })), [widget?.layout, inherited]);
  const row = rows.find(r => r.region.path === selected);
  const region = widget && selected ? findRegion(widget.layout, selected) : null;
  const port = canvasPort.value;
  useEffect(() => { documentShown(widget ? { widget: widget.id } : undefined); }, [widget?.id]);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      undoKeysOnBody(event);
      if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() === "f" && focusLibrarySearch()) event.preventDefault();
      else if (event.key.toLowerCase() === "p") {
        event.preventDefault();
        returnToScreens();
        pickerOpen.value = true;
      }
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, []);

  const saveAt = async (path: string | undefined, ops: EditOp[]): Promise<boolean> => {
    if (!widget || inherited) return false;
    const before = sameTarget(app.selection.value, target) ? app.selection.value : targetSelection(target);
    const after = targetSelection(target, path);
    app.selection.value = after;
    const outcome = await edit(ops, { before, after });
    const kept = outcome === "saved" || outcome === "pending";
    if (!kept && sameTarget(app.selection.value, target) && app.selection.value.region === path) app.selection.value = before;
    return kept;
  };
  const contract = model?.design?.ok ? files[model.design.contract] : undefined;
  return <div class="screens" onKeyDown={undoKeys}>
    <InSidebar>{model ? <Library kinds={model.kinds} widgets={model.widgets} files={files} contract={contract} contractHash={model.design?.hash} editWidget={openWidgetDefinition} onViewKeys={undoKeys} /> : null}</InSidebar>
    <main id="main" class="screens__main">
      <h1 class="visually-hidden">{widget ? `Widget · ${widget.title || widget.id}` : `Widget · ${wanted}`}</h1>
      <Toolbar tabs={[{ id: "widget-layout", label: "Definition" }]} current="widget-layout" panel="widget-panel" onTab={() => undefined}
        picker={<button type="button" class="button button--small" onClick={returnToScreens}>Back to screens</button>}
        history={{ canUndo: canUndo.value, canRedo: canRedo.value, undo: () => void undo(), redo: () => void redo() }}
        design={model?.design} status={invalidDestination ? "Destination not saved · check Navigates to" : saveStatus.value} onSay={text => { saveStatus.value = text; }}
        viewportControls={widget && !inherited ? <ZoomControl /> : undefined} />
      {inherited ? <p class="screens__note">Widget {wanted} comes from base {widget?.base} and is read-only here. Change it in the base, or edit a screen instance’s supported overrides.</p> : null}
      <div class="screens__panel" id="widget-panel" role="tabpanel" aria-labelledby={tabId("widget-layout")}>
        <div class="screens__canvas">
          {widget ? inherited ? <InheritedPreview files={files} widget={widget} /> : <Canvas files={files} document={widget} target={target} formFactor="" zoom={wireframeZoom.value} root="layout" layout={widget.layout} selected={selected} onSelect={path => { app.selection.value = targetSelection(target, path); }} />
            : <p class="screens__note">{model ? `There is no widget ${wanted}. Choose another definition in the library, or return to screens.` : "Reading the project…"}</p>}
        </div>
      </div>
      <LintPanel />
    </main>
    {widget && model ? <InInspector>
      <aside class="screens__aside" aria-label="Inspector" onKeyDown={undoKeys}>
        <div class="screens__aside-head">
          <h2 class="screens__aside-title">Shared definition</h2>
          <div class="screens__tree-actions" role="toolbar" aria-label="Layout">
            <button type="button" class="tb-btn tb-btn--small" aria-label="Add region" title="Add region" disabled={inherited || !port} onClick={() => { canvasPort.peek()?.add({ kind: "text" }); }}><Icon name="plus" /></button>
            <button type="button" class="tb-btn tb-btn--small" aria-label={`Remove${region ? ` ${regionName(region)}` : ""}`} title="Remove region" disabled={!row?.movable} onClick={() => { if (region && row?.movable) void saveAt(undefined, [{ op: "removeRegion", widget: wanted, path: region.path }]); }}><Icon name="minus" /></button>
          </div>
        </div>
        <RegionTree label="Widget layout" rows={rows} selected={selected} onSelect={path => { app.selection.value = targetSelection(target, path); }} onMove={async (moving, by) => {
          const to = moveTarget(moving, by);
          return to ? saveAt(to.path, [{ op: "moveRegion", widget: wanted, path: moving.region.path, index: to.index }]) : false;
        }} />
        <RemoveWidget id={wanted} />
        <fieldset class="widget-inspector" disabled={inherited}>
          <legend class="visually-hidden">Widget properties</legend>
          <Inspector onInvalidDestination={setInvalidDestination}
            model={model} transitions={transitions} widget={widget} region={region} kinds={model.kinds} presentations={model.presentations} screenIds={model.screens.map(s => s.id)} tokenWidgets={model.design?.widgets} widgetIds={model.widgets.map(value => value.id)} editWidget={openWidgetDefinition}
            bases={new Map(model.widgets.filter(w => w.base).map(w => [w.id, w.base]))}
            sourceVersion={files}
            previewSource={async (path, key, valueSource) => { await dryEdit(app.files.value, [{ op: "set", widget: wanted, path, key, valueSource }]); }}
            setSource={(path, key, valueSource) => saveAt(selected, [{ op: "set", widget: wanted, path, key, valueSource }])}
            set={(path, key, value) => saveAt(selected, [{ op: "set", widget: wanted, path, key, value }])} />
        </fieldset>
      </aside>
    </InInspector> : null}
  </div>;
}
