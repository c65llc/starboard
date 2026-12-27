// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The inspector: the screen's fields and the selected region's, each one a
// `set` edit on typing in a live draft, on Enter or on leaving a text
// field, or on choosing an option (Fields.tsx). The less-used ones are in
// folds below (ScreenProperties.tsx, RegionProperties.tsx). An emptied field removes its key. kind and
// presentation are selects of core.model's vocabularies; to is a combobox
// of the project's screen IDs.

import type { Model, Region, Screen, Widget } from "@c65llc/starboard-core";

import { useEffect, useRef } from "preact/hooks";

import { PixelsField, Select, TextField } from "./Fields.tsx";
import { ParameterFields } from "./ParameterFields.tsx";
import { RegionProperties } from "./RegionProperties.tsx";
import { ScreenIdentity } from "./ScreenIdentity.tsx";
import { ScreenProperties } from "./ScreenProperties.tsx";
import { closeIds, idFrom, titleFrom } from "../screens/naming.ts";
import { wantedField } from "../screens/editor.ts";
import { instanceHint, newScreenProblem, regionName, uniqueName, widgetPartHint, yamlSource } from "../screens/logic.ts";
import { namedRegions, regionsIn } from "../screens/properties.ts";

interface SharedProps {
  onInvalidDestination?: ((invalid: boolean) => void) | undefined;
  /** What the project has to choose from: areas, platforms, form factors, screens and interactions. */
  model?: Model | undefined;
  /** The design system's transition tokens, by name. */
  transitions?: readonly string[] | undefined;
  tokenWidgets?: string[] | undefined;
  widgetIds?: string[];
  editWidget?(widget: string): void;
  region: Region | null;
  kinds: string[];
  presentations: string[];
  screenIds: string[];
  /** The extended base each base widget is from, by widget ID; absent or empty when the project extends none. */
  bases?: ReadonlyMap<string, string>;
  /** set sets key on the region at path, or on the screen when path is "". */
  set(path: string, key: string, value: unknown): unknown;
  /** setSource preserves scalar values in structured property replacements. */
  setSource?(path: string, key: string, source: string): unknown;
  /** previewSource uses the authoritative dry-run transaction and never writes. */
  previewSource?(path: string, key: string, source: string): Promise<void>;
  sourceVersion?: object;
  liveDraft?: boolean;
  /** createScreen registers a screen called id and links the region at path to it, in one change; absent where it cannot. */
  createScreen?(id: string, path: string): unknown;
  /** renameRegion names the region at path to wherever the project names it; absent where only its own layout does. */
  renameRegion?(path: string, to: string): unknown;
}

type Props = SharedProps & ({ screen: Screen; screenTitleDraft?: string | undefined; widget?: never } | { widget: Widget; screen?: never; screenTitleDraft?: never });

const orNull = (v: string) => (v === "" ? null : v);

/** The column counts a grid may have (registry.MaxColumns). */
const GRID_COLUMNS = Array.from({ length: 12 }, (_, i) => String(i + 1));

/** The kinds that hold children (registry.Containers): they take padding and gap. */
const CONTAINERS = new Set([
  "column", "row", "section", "bar", "footer", "card", "grid", "wrap", "split", "sidebar",
  "scroll", "carousel", "overlay", "tab-group", "accordion", "disclosure", "popover", "freeform",
]);

/** The containers that align and justify their children (registry.Aligned). */
const ALIGNED = new Set(["column", "section", "card", "sidebar", "disclosure", "popover", "row", "bar", "footer", "wrap"]);

export function Inspector({ onInvalidDestination, model, transitions, screen, screenTitleDraft, widget, region, kinds, presentations, screenIds, bases, tokenWidgets, widgetIds, editWidget, set, setSource, previewSource, sourceVersion, liveDraft, createScreen, renameRegion }: Props) {
  const scope = screen ? `screen:${screen.id}` : `widget:${widget.id}`;
  const definitionButton = (id: string) => editWidget ? <button type="button" class="button button--small" onClick={() => editWidget(id)}>{bases?.has(id) ? "Inspect" : "Edit"} {id} definition</button> : null;
  const home = useRef<HTMLDivElement>(null);
  const wanted = wantedField.value;
  // A finding chosen in Problems is about one of these fields: go to it, opening the fold it is in.
  useEffect(() => {
    if (!wanted) return;
    const form = home.current?.querySelector(region ? "form" : "form:last-of-type");
    const label = [...(form?.querySelectorAll<HTMLElement>("label.field") ?? [])].find((each) => each.querySelector("span")?.textContent === wanted.label);
    if (!label) return;
    wantedField.value = null;
    const fold = label.closest("details");
    if (fold) fold.open = true;
    const control = label.querySelector<HTMLElement>("input, textarea, select");
    control?.scrollIntoView?.({ block: "center" });
    control?.focus();
  }, [wanted, region?.path, scope]);
  const noSubmit = (e: Event) => e.preventDefault();
  const instance = region?.widget ? region.instanceProperties : undefined;
  const authoredRequires = instance ? instance.requires ?? "" : region?.requires ?? "";
  const authoredStory = region?.widget ? instance?.story ?? "" : region?.story ?? "";
  const selectedStatus = instance ? instance.status ?? "inherit" : region?.status || "shipped";
  const inheritedValues = instance && region ? [
    !instance.width && region.width ? `width ${region.width}` : "",
    !instance.requires && region.requires ? `capability ${region.requires}` : "",
    !instance.platformNote && region.platformNote ? `note ${region.platformNote}` : "",
  ].filter(Boolean).join(" · ") : "";
  const linkTo = (path: string, id: string) => (setSource ? setSource(path, "to", yamlSource(orNull(id))) : set(path, "to", orNull(id)));
  const layouts = screen ? [screen.layout, ...Object.values(screen.layouts)] : [widget.layout];
  const ownLayout = layouts.find((layout) => region !== null && regionsIn(layout).some((each) => each.path === region.path)) ?? [];
  const isTaken = (name: string) => name !== region?.name && namedRegions(ownLayout).includes(name);
  const rename = (name: string) => {
    if (!region) return;
    if (renameRegion && name !== "") return void renameRegion(region.path, name);
    set(region.path, "region", orNull(name));
  };
  const own = (screen ? <form class="inspector__form" aria-label="Screen" onSubmit={noSubmit} key={`screen:${screen.id}`}>
        <h2 class="inspector__title">Screen · {screen.id}</h2>
        <TextField label="Title" live={liveDraft} value={screenTitleDraft ?? screen.title} required commit={(v) => set("", "title", v)} />
        <Select
          label="Presentation"
          value={screen.presentation}
          options={presentations}
          commit={(v) => set("", "presentation", v)}
        />
        <TextField label="Purpose" multiline live={liveDraft} value={screen.purpose} commit={(v) => set("", "purpose", orNull(v))} />
        <ScreenProperties screen={screen} model={model} set={(key, value) => set("", key, value)} />
        {model ? <ScreenIdentity screen={screen} model={model} /> : null}
      </form> : <form class="inspector__form" aria-label="Widget" onSubmit={noSubmit} key={scope}>
        <h2 class="inspector__title">Widget · {widget.id}</h2>
        <TextField label="Title" value={widget.title} required commit={v => set("", "title", v)} />
        <TextField label="Purpose" multiline value={widget.purpose} commit={v => set("", "purpose", orNull(v))} />
        <TextField label="Widget story" value={widget.story ?? ""} commit={v => set("", "story", orNull(v))} />
        <TextField label="Token widget" value={widget.tokens} list="inspector-token-widgets" hint="An Airframe widget ID; clear to remove the token link." commit={v => set("", "tokens", orNull(v))} />
        <datalist id="inspector-token-widgets">{tokenWidgets?.map(id => <option key={id} value={id} />)}</datalist>
      </form>);
  return (
    <div class="inspector" ref={home}>
      {/* The region selected comes first: it is what the last click was for, and its fields must be in view after it. */}
      {region?.inWidget ? (
        <div class="inspector__form" aria-label={`Region · ${regionName(region)}`} key={`part:${scope}:${region.path}`}>
          <h2 class="inspector__title">Region · {regionName(region)}</h2>
          <p class="inspector__hint">{widgetPartHint(region.inWidget, bases?.get(region.inWidget))}</p>
          {region.story ? <p class="inspector__hint">Storybook story: {region.story}</p> : null}
          {definitionButton(region.inWidget)}
        </div>
      ) : region ? (
        <form
          class="inspector__form"
          aria-label={`Region · ${regionName(region)}`}
          onSubmit={noSubmit}
          key={`region:${scope}:${region.path}:${region.line}`}
        >
          <h2 class="inspector__title">Region · {regionName(region)}</h2>
          <TextField label="Name" value={region.name} required={!region.path.endsWith(".item")} tidy={idFrom}
            check={(v) => (v !== "" && idFrom(v) === "" ? "A name needs a letter, such as save-button." : isTaken(idFrom(v)) ? `This layout already has a region called ${idFrom(v)}.` : undefined)}
            remedies={(v) => (isTaken(idFrom(v)) ? [uniqueName([ownLayout], idFrom(v))].map((name) => ({ label: `Use ${name}`, run: () => void rename(name) })) : [])}
            commit={rename} />
          <TextField label="Region story" value={authoredStory} hint="The Storybook story that shows this region built, by its ID." commit={(v) => set(region.path, "story", orNull(v))} />
          {region.widget && !authoredStory && region.story ? <p class="inspector__hint">Inherited story: {region.story}</p> : null}
          {region.widget ? (
            <div><Select label="Widget" value={region.widget} options={widgetIds ?? []} commit={value => set(region.path, "widget", value)} /><p class="inspector__hint">{instanceHint(region.widget, bases?.get(region.widget))}</p>{definitionButton(region.widget)}</div>
          ) : (
            <>
              <Select label="Kind" value={region.kind} options={kinds} commit={(v) => set(region.path, "kind", v)} />
              <TextField label="Label" live={liveDraft} value={region.label} commit={(v) => set(region.path, "label", orNull(v))} />
              {region.kind === "grid" ? (
                <Select
                  label="Columns"
                  value={String(region.columns ?? 2)}
                  options={GRID_COLUMNS}
                  commit={(v) => set(region.path, "columns", Number(v))}
                />
              ) : null}
              {ALIGNED.has(region.kind) ? (
                <>
                  <Select
                    label="Align"
                    value={region.align ?? "stretch"}
                    options={["stretch", "start", "center", "end"]}
                    commit={(v) => set(region.path, "align", v === "stretch" ? null : v)}
                  />
                  <Select
                    label="Justify"
                    value={region.justify ?? "start"}
                    options={["start", "center", "end", "space-between"]}
                    commit={(v) => set(region.path, "justify", v === "start" ? null : v)}
                  />
                </>
              ) : null}
              {CONTAINERS.has(region.kind) ? (
                <>
                  <PixelsField label="Padding" value={region.padding} commit={(v) => set(region.path, "padding", v)} />
                  <PixelsField label="Gap" value={region.gap} commit={(v) => set(region.path, "gap", v)} />
                </>
              ) : null}
              <TextField
                label="Navigates to"
                onProblem={onInvalidDestination}
                value={region.to}
                list="inspector-screen-ids"
                hint="A screen ID; leave empty for none."
                check={(v) => (v === "" || screenIds.includes(v) ? undefined : `Destination not saved. No screen is called ${v}.`)}
                remedies={(v) => [
                  { label: region.to ? `Restore ${region.to}` : "Clear destination", run: () => undefined },
                  ...closeIds(v, screenIds).filter(id => id !== region.to).map((id) => ({ label: `Use ${id}`, run: () => void linkTo(region.path, id) })),
                  ...(createScreen && model && newScreenProblem({ id: v, title: titleFrom(v) }, model.screens, model.idPattern) === null
                    ? [{ label: `Create ${v}`, run: () => void createScreen(v, region.path) }]
                    : []),
                ]}
                commit={(v) => linkTo(region.path, v)}
              />
              <datalist id="inspector-screen-ids">
                {screenIds.map((id) => (
                  <option key={id} value={id} />
                ))}
              </datalist>
              {setSource && previewSource ? <ParameterFields key={`${region.path}:${region.to}`} to={region.to} params={region.params} sources={region.paramsSource} version={sourceVersion} preview={source => previewSource(region.path, "params", source)} commit={source => setSource(region.path, "params", source)} /> : null}
            </>
          )}
          {instance ? <p class="inspector__hint">Empty overrides follow the widget definition.{inheritedValues ? ` Inherited values are ${inheritedValues}.` : ""} Interactions here add to the definition’s.</p> : null}
          {region.position ? (
            <fieldset class="inspector__position">
              <legend>Position in the freeform</legend>
              <PixelsField label="X" value={region.position.x} commit={(v) => v !== null && set(region.path, "position.x", v)} />
              <PixelsField label="Y" value={region.position.y} commit={(v) => v !== null && set(region.path, "position.y", v)} />
              <PixelsField label="Width" least={1} value={region.position.width} commit={(v) => set(region.path, "position.width", v)} />
              <PixelsField label="Height" least={1} value={region.position.height} commit={(v) => set(region.path, "position.height", v)} />
              {!instance || instance.position ? <button type="button" class="button button--small" onClick={() => set(region.path, "position", null)}>Clear position</button> : null}
            </fieldset>
          ) : null}
          <TextField
            label="Requires capability"
            hint="What the device or account must offer for this to show, such as camera."
            value={authoredRequires}
            commit={(v) => set(region.path, "requires", orNull(v))}
          />
          <fieldset class="inspector__status">
            <legend>Status</legend>
            {instance ? <label class="radio">
              <input type="radio" name={`status-${region.path}`} value="inherit" checked={selectedStatus === "inherit"} onChange={() => set(region.path, "status", null)} />{" "}
              Inherit widget status ({region.status || "shipped"})
            </label> : null}
            {(["shipped", "proposed"] as const).map((st) => (
              <label key={st} class="radio">
                <input
                  type="radio"
                  name={`status-${region.path}`}
                  value={st}
                  checked={selectedStatus === st}
                  onChange={() => set(region.path, "status", st)}
                />{" "}
                {st === "shipped" ? "shipped" : "proposed: not built yet, so it is drawn dashed"}
              </label>
            ))}
          </fieldset>
          <RegionProperties
            region={region}
            screen={screen}
            widget={widget}
            model={model}
            screenIds={screenIds}
            transitions={transitions}
            isContainer={CONTAINERS.has(region.kind)}
            set={(key, value, path) => set(path ?? region.path, key, value)}
            setSource={setSource ? (key, source) => setSource(region.path, key, source) : undefined}
            preview={previewSource ? (key, source) => previewSource(region.path, key, source) : undefined}
          />
        </form>
      ) : null}
      {own}
      {region ? null : <p class="inspector__hint">Select a region in the layout to edit it.</p>}
    </div>
  );
}
