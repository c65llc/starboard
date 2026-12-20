// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The inspector: the screen's fields and the selected region's, each one a
// `set` edit on typing in a live draft, on Enter or on leaving a text
// field, or on choosing an option. An emptied field removes its key. kind and
// presentation are selects of core.model's vocabularies; to is a combobox
// of the project's screen IDs.

import type { TargetedEvent, TargetedKeyboardEvent } from "preact";
import { ParameterFields } from "./ParameterFields.tsx";
import { PropertyField } from "./PropertyField.tsx";
import type { PropertyKind } from "./PropertyField.tsx";
import { layoutValue, regionPropertySource } from "../screens/logic.ts";
import { useRef, useState } from "preact/hooks";
import type { Region, Screen, Widget } from "@c65llc/starboard-core";

import { instanceHint, regionName, widgetPartHint } from "../screens/logic.ts";

interface SharedProps {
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
  set(path: string, key: string, value: unknown): void;
  /** setSource preserves scalar values in structured property replacements. */
  setSource?(path: string, key: string, source: string): void;
  /** previewSource uses the authoritative dry-run transaction and never writes. */
  previewSource?(path: string, key: string, source: string): Promise<void>;
  sourceVersion?: object;
  liveDraft?: boolean;
}

type Props = SharedProps & ({ screen: Screen; screenTitleDraft?: string | undefined; widget?: never } | { widget: Widget; screen?: never; screenTitleDraft?: never });

interface TextProps {
  label: string;
  value: string;
  commit(value: string): void;
  list?: string;
  required?: boolean;
  hint?: string;
  live?: boolean | undefined;
  /** Wraps long text and grows to show all of it (a purpose), instead of scrolling one line; Enter still commits. */
  multiline?: boolean;
}

/**
 * Live fields hold the exact text and cursor while validation redraws the canvas.
 * Other fields commit on Enter or blur, and only when the value differs.
 * Enter always commits a differing value, so pressing it again retries an
 * edit that was refused or reloaded. The change event the browser fires
 * when the field then loses focus does not commit what Enter just did (the
 * prop still holds the old value until the edit lands); typing again
 * clears that.
 */
function TextField({ label, value, commit, list, required, hint, live, multiline }: TextProps) {
  const [focusedText, setFocusedText] = useState<string | null>(null);
  const sent = useRef<string | null>(null);
  const displayedText = live ? focusedText ?? value : value;
  const done = (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>, enter: boolean) => {
    const next = e.currentTarget.value.trim();
    if (next === value || (!enter && next === sent.current)) return;
    if (required && next === "") {
      e.currentTarget.value = value;
      return;
    }
    sent.current = next;
    commit(next);
  };
  // The same handlers on either element: one line, or a purpose that wraps and grows.
  const shared = {
    "aria-label": label,
    "data-live-draft": live ? "" : undefined,
    value: displayedText,
    required,
    "aria-invalid": live && required && displayedText.trim() === "" ? true : undefined,
    "aria-describedby": hint ? `${list ?? label}-hint` : undefined,
    onFocus: (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (!live) return;
      sent.current = value;
      setFocusedText(e.currentTarget.value);
    },
    onInput: (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (!live) {
        sent.current = null;
        return;
      }
      const next = e.currentTarget.value;
      const trimmed = next.trim();
      setFocusedText(next);
      if (trimmed === sent.current) return;
      sent.current = trimmed;
      commit(trimmed);
    },
    // A browser may fire change for native undo while focus stays here.
    // Persist on explicit Enter or blur; keep that local undo out of history.
    onChange: (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (!live && document.activeElement !== e.currentTarget) done(e, false);
    },
    onBlur: (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (live) setFocusedText(null);
      else done(e, false);
    },
    onKeyDown: (e: TargetedKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (!live) done(e, true);
      }
    },
  };
  return (
    <label class="field">
      <span>{label}</span>
      {multiline ? (
        <textarea class="field__grow" rows={Math.min(6, Math.max(1, Math.ceil(displayedText.length / 34)))} {...shared} />
      ) : (
        <input type="text" list={list} {...shared} />
      )}
      {hint ? (
        <small class="field__hint" id={`${list ?? label}-hint`}>
          {hint}
        </small>
      ) : null}
    </label>
  );
}

function Select({ label, value, options, commit }: { label: string; value: string; options: string[]; commit(v: string): void }) {
  const all = options.includes(value) ? options : [value, ...options];
  return (
    <label class="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => commit(e.currentTarget.value)}>
        {all.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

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

/**
 * pixels reads a pixel field as screens.yaml takes it: a whole number, or
 * null (removing the key) when empty; undefined when it is neither, which
 * commits nothing.
 */
export function pixels(v: string, least = 0): number | null | undefined {
  if (v === "") return null;
  if (!/^\d+$/.test(v)) return undefined;
  const n = Number(v);
  return n >= least && n <= 10000 ? n : undefined;
}

/** PixelsField is a TextField of whole pixels, committing a number, or null when emptied. */
function PixelsField({ label, value, least, commit }: { label: string; value: number | undefined; least?: number; commit(v: number | null): void }) {
  return (
    <TextField
      label={label}
      value={value === undefined ? "" : String(value)}
      hint="Pixels; leave empty for the default."
      commit={(v) => {
        const n = pixels(v, least);
        if (n !== undefined) commit(n);
      }}
    />
  );
}

export function Inspector({ screen, screenTitleDraft, widget, region, kinds, presentations, screenIds, bases, tokenWidgets, widgetIds, editWidget, set, setSource, previewSource, sourceVersion, liveDraft }: Props) {
  const scope = screen ? `screen:${screen.id}` : `widget:${widget.id}`;
  const definitionButton = (id: string) => editWidget ? <button type="button" class="button button--small" onClick={() => editWidget(id)}>{bases?.has(id) ? "Inspect" : "Edit"} {id} definition</button> : null;
  const noSubmit = (e: Event) => e.preventDefault();
  const screenFields: [string, string, PropertyKind][] = [
    ["area", "Area", "text"], ["status", "Status (shared value or platform map)", "status"],
    ["platforms", "Platforms", "strings"], ["formFactors", "Form factors", "strings"], ["platformNote", "Platform note", "text"],
    ["states", "States", "strings"], ["files", "Implementation files by platform", "files"],
    ["screenshots", "Screenshots by platform", "stringMap"], ["comp", "Design comp by form factor", "comp"],
    ["fidelity", "Fidelity", "fidelity"], ["fidelityNote", "Fidelity note", "text"],
  ];
  const regionFields: [string, string, PropertyKind][] = [
    ["width", "Width", "width"], ["platformNote", "Region platform note", "text"],
    ...(region?.widget ? [["set", "Widget property overrides", "object"] as [string, string, PropertyKind]] : [["style", "Style tokens", "stringMap"] as [string, string, PropertyKind]]),
  ];
  if (region && screen) regionFields.push(["in", "Visible in states", "strings"]);
  if (region) regionFields.push(["on", "Interactions", "array"]);
  if (region && !region.widget) regionFields.push(["transition", "Transition token", "text"]);
  const instance = region?.widget ? region.instanceProperties : undefined;
  const authoredRequires = instance ? instance.requires ?? "" : region?.requires ?? "";
  const authoredStory = region?.widget ? instance?.story ?? "" : region?.story ?? "";
  const selectedStatus = instance ? instance.status ?? "inherit" : region?.status || "shipped";
  const inheritedValues = instance && region ? [
    !instance.width && region.width ? `width ${region.width}` : "",
    !instance.requires && region.requires ? `capability ${region.requires}` : "",
    !instance.platformNote && region.platformNote ? `note ${region.platformNote}` : "",
  ].filter(Boolean).join(" · ") : "";
  if (region && !region.widget && CONTAINERS.has(region.kind)) regionFields.push(["children", "Child regions", "array"]);
  if (region?.kind === "list" && !region.widget) regionFields.push(["item", "List row", "object"], ["empty", "Empty state", "object"]);
  if (region && !region.widget && ["tabs", "nav", "menu"].includes(region.kind)) regionFields.push(["items", "Navigation items", "array"]);
  const regionValues = region && !region.inWidget ? layoutValue([region])[0] as Record<string, unknown> : {};
  return (
    <div class="inspector">
      {screen ? <form class="inspector__form" aria-label="Screen" onSubmit={noSubmit} key={`screen:${screen.id}`}>
        <h2 class="inspector__title">Screen · {screen.id}</h2>
        <TextField label="Title" live={liveDraft} value={screenTitleDraft ?? screen.title} required commit={(v) => set("", "title", v)} />
        <Select
          label="Presentation"
          value={screen.presentation}
          options={presentations}
          commit={(v) => set("", "presentation", v)}
        />
        <TextField label="Purpose" multiline live={liveDraft} value={screen.purpose} commit={(v) => set("", "purpose", orNull(v))} />
        <details>
          <summary>More screen properties</summary>
          <p class="field__hint">Shared values and explicit platform maps. Blank optional fields restore defaults. Structured fields use JSON; the core validates the source.</p>
          {screenFields.map(([key, label, kind]) => <PropertyField key={`${key}:${JSON.stringify(screen.properties?.[key])}`} label={label} kind={kind} value={screen.properties?.[key]} commit={(value) => set("", key, value)} />)}
        </details>
      </form> : <form class="inspector__form" aria-label="Widget" onSubmit={noSubmit} key={scope}>
        <h2 class="inspector__title">Widget · {widget.id}</h2>
        <TextField label="Title" value={widget.title} required commit={v => set("", "title", v)} />
        <TextField label="Purpose" multiline value={widget.purpose} commit={v => set("", "purpose", orNull(v))} />
        <TextField label="Widget story" value={widget.story ?? ""} commit={v => set("", "story", orNull(v))} />
        <TextField label="Token widget" value={widget.tokens} list="inspector-token-widgets" hint="An Airframe widget ID; clear to remove the token link." commit={v => set("", "tokens", orNull(v))} />
        <datalist id="inspector-token-widgets">{tokenWidgets?.map(id => <option key={id} value={id} />)}</datalist>
      </form>}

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
          <TextField label="Name" value={region.name} required={!region.path.endsWith(".item")} commit={(v) => set(region.path, "region", orNull(v))} />
          <TextField label="Region story" value={authoredStory} commit={(v) => set(region.path, "story", orNull(v))} />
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
                value={region.to}
                list="inspector-screen-ids"
                hint="A screen ID; leave empty for none."
                commit={(v) => setSource ? setSource(region.path, "to", JSON.stringify(orNull(v))) : set(region.path, "to", orNull(v))}
              />
              <datalist id="inspector-screen-ids">
                {screenIds.map((id) => (
                  <option key={id} value={id} />
                ))}
              </datalist>
              {setSource && previewSource ? <ParameterFields key={`${region.path}:${region.to}:${JSON.stringify(region.paramsSource ?? region.params)}`} to={region.to} params={region.params} sources={region.paramsSource} version={sourceVersion} preview={source => previewSource(region.path, "params", source)} commit={source => setSource(region.path, "params", source)} /> : null}
            </>
          )}
          {instance ? <p class="inspector__hint">Empty overrides follow the widget definition.{inheritedValues ? ` Inherited values are ${inheritedValues}.` : ""} The Interactions field adds actions to the definition’s interactions.</p> : null}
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
                {st === "shipped" ? "shipped" : "proposed — drawn dashed; an agent pass builds it"}
              </label>
            ))}
          </fieldset>
          <details>
            <summary>More region properties</summary>
            {regionFields.map(([key, label, kind]) => {
              const source = setSource && (kind === "object" || kind === "array") ? regionPropertySource(region, key) : undefined;
              return <PropertyField key={`${region.path}:${key}:${source ?? JSON.stringify(regionValues[key])}`} label={label} kind={kind} value={regionValues[key]} source={source} commitSource={setSource ? value => setSource(region.path, key, value) : undefined} commit={(value) => set(region.path, key, value)} />;
            })}
          </details>
        </form>
      ) : (
        <p class="inspector__hint">Select a region in the layout to edit it.</p>
      )}
    </div>
  );
}
