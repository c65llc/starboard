// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen's wireframe as a canvas: core's drawing as an <img> (never
// inlined: labels are user content), and over it an HTML hit layer, one
// listbox option per region core placed, so selection, focus and editing are
// the page's own and a selection change draws nothing again. Selection is by
// path. The layer is a roving-tabindex listbox, one Tab stop; Enter or a
// double-click edits the region's label in place. Moves and the palette build
// on this (children).

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import type { Files, Region, RegionBox, Screen } from "@c65llc/starboard-core";

import { getCore } from "../core.ts";
import { edit } from "../screens/history.ts";
import { regionName, treeRows } from "../screens/logic.ts";
import { dataUrl } from "./Wireframe.tsx";

interface Props {
  files: Files;
  screen: Screen;
  formFactor: string;
  /** The path of the layout's root: "" or `layouts.<formFactor>`. */
  root: string;
  /** The layout shown: what the regions' boxes are looked up in. */
  layout: Region[];
  /** The selected region's path. */
  selected?: string | undefined;
  onSelect(path?: string): void;
  /** The palette (beside the canvas). */
  children?: ComponentChildren;
}

type Drawn =
  | { key: string; src: string; alt: string; width: number; height: number; boxes: RegionBox[] }
  | { key: string; error: string };

/** percent is v/of as a CSS percentage. */
const percent = (v: number, of: number) => `${(v / of) * 100}%`;

export function Canvas({ files, screen, formFactor, root, layout, selected, onSelect, children }: Props) {
  const key = `${screen.id}\u0000${formFactor}`;
  const title = screen.title || screen.id;
  const alt = `Wireframe of ${screen.id} on ${formFactor}`;
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [focused, setFocused] = useState<string | undefined>(undefined);
  const [editing, setEditing] = useState<string | undefined>(undefined);
  const wantFocus = useRef(false);
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    getCore()
      .renderLayout(files, screen.id, formFactor)
      .then((r) => live && setDrawn({ key, src: dataUrl(r.svg), alt, width: r.width, height: r.height, boxes: r.regions }))
      .catch((err: unknown) => live && setDrawn({ key, error: err instanceof Error ? err.message : String(err) }));
    return () => {
      live = false;
    };
  }, [files, screen.id, formFactor, key, alt]);

  const byPath = useMemo(() => new Map(treeRows(layout).map((r) => [r.region.path, r.region])), [layout]);
  // The regions core drew, in tree order, that the layout still has: until a
  // redraw arrives after an edit the boxes may name one it no longer does.
  const options = useMemo(() => {
    if (!drawn || !("boxes" in drawn)) return [];
    return drawn.boxes.flatMap((box) => {
      const region = box.shown ? byPath.get(box.path) : undefined;
      return region ? [{ box, region }] : [];
    });
  }, [drawn, byPath]);

  const has = (p: string | undefined) => p !== undefined && options.some((o) => o.box.path === p);
  const active = has(focused) ? focused : has(selected) ? selected : options[0]?.box.path;

  useLayoutEffect(() => {
    if (!wantFocus.current || editing !== undefined || !active) return;
    wantFocus.current = false;
    layer.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(active)}"]`)?.focus();
  });

  const go = (at: number) => {
    const o = options[Math.max(0, Math.min(options.length - 1, at))];
    if (!o) return;
    wantFocus.current = true;
    setFocused(o.box.path);
    onSelect(o.box.path);
  };

  const onKeyDown = (e: KeyboardEvent, at: number) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    let handled = true;
    if (e.key === "ArrowUp" || e.key === "ArrowLeft") go(at - 1);
    else if (e.key === "ArrowDown" || e.key === "ArrowRight") go(at + 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(options.length - 1);
    else if (e.key === "Escape") onSelect(undefined);
    else if (e.key === "Enter") startEditing(options[at]?.box.path);
    else handled = false;
    if (handled) e.preventDefault();
  };

  const startEditing = (path: string | undefined) => {
    if (path === undefined) return;
    setFocused(path);
    onSelect(path);
    setEditing(path);
  };

  /** finish ends the label edit, committing text unless it is null, and puts focus back on the option. */
  const finish = (path: string, text: string | null, refocus: boolean) => {
    setEditing(undefined);
    if (refocus) {
      wantFocus.current = true;
      setFocused(path);
    }
    const region = byPath.get(path);
    if (text === null || !region) return;
    const label = text.trim();
    if (label === (region.label || "")) return;
    void edit([{ op: "set", screen: screen.id, path, key: "label", value: label || null }]);
  };

  const selectedRegion = selected ? byPath.get(selected) : undefined;
  const editingRegion = editing !== undefined ? byPath.get(editing) : undefined;
  const editingBox = options.find((o) => o.box.path === editing)?.box;
  // What a screen reader is told as the mode changes.
  const said = editingRegion
    ? `Editing the label of ${regionName(editingRegion)}`
    : selectedRegion
      ? `Selected ${regionName(selectedRegion)}`
      : "";

  return (
    <figure class="canvas" data-root={root}>
      {drawn && "src" in drawn ? (
        <div class="canvas__stage" style={{ aspectRatio: `${drawn.width} / ${drawn.height}` }}>
          <img class="canvas__image" src={drawn.src} alt={drawn.alt} />
          <div
            class="canvas__layer"
            role="listbox"
            aria-label={`Regions of ${title} on ${formFactor}`}
            ref={layer}
            onClick={(e) => {
              if (e.target === e.currentTarget) onSelect(undefined);
            }}
          >
            {options.map(({ box, region }, at) => (
              <div
                key={box.path}
                role="option"
                class="canvas__region"
                data-path={box.path}
                aria-label={`${regionName(region)} · ${region.kind}`}
                aria-selected={box.path === selected ? "true" : "false"}
                tabIndex={box.path === active ? 0 : -1}
                style={{
                  left: percent(box.x, drawn.width),
                  top: percent(box.y, drawn.height),
                  width: percent(box.w, drawn.width),
                  height: percent(box.h, drawn.height),
                }}
                onClick={() => {
                  setFocused(box.path);
                  onSelect(box.path);
                }}
                onDblClick={() => startEditing(box.path)}
                onFocus={() => setFocused(box.path)}
                onKeyDown={(e) => onKeyDown(e, at)}
              />
            ))}
          </div>
          {editingRegion && editingBox ? (
            <LabelInput
              key={editingBox.path}
              name={regionName(editingRegion)}
              value={editingRegion.label || ""}
              style={{
                left: percent(editingBox.x, drawn.width),
                top: percent(editingBox.y, drawn.height),
                width: percent(editingBox.w, drawn.width),
                height: percent(editingBox.h, drawn.height),
              }}
              onDone={(text, refocus) => finish(editingBox.path, text, refocus)}
            />
          ) : null}
        </div>
      ) : drawn && drawn.key === key && "error" in drawn ? (
        <p class="canvas__note canvas__note--error">The wireframe could not be drawn: {drawn.error}</p>
      ) : (
        <p class="canvas__note">Drawing the wireframe…</p>
      )}
      <figcaption>{formFactor} · generated from screens.yaml</figcaption>
      <div class="visually-hidden" role="status">
        {said}
      </div>
      {children}
    </figure>
  );
}

interface LabelInputProps {
  name: string;
  value: string;
  style: Record<string, string>;
  /** onDone: text to commit (null to cancel), and whether focus goes back to the region. */
  onDone(text: string | null, refocus: boolean): void;
}

/** The label's text field, over the region's box. */
function LabelInput({ name, value, style, onDone }: LabelInputProps) {
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const finish = (text: string | null, refocus: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(text, refocus);
  };
  return (
    <input
      ref={input}
      class="canvas__label"
      type="text"
      aria-label={`Label of ${name}`}
      defaultValue={value}
      style={style}
      onKeyDown={(e) => {
        // The field keeps its keys: neither the region's nor the view's shortcuts see them.
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          finish(e.currentTarget.value, true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(null, true);
        }
      }}
      onBlur={(e) => finish(e.currentTarget.value, e.relatedTarget === null)}
    />
  );
}
