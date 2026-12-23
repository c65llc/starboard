// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen's wireframe as a canvas: core's drawing as an <img> (never
// inlined: labels are user content), and over it an HTML hit layer, one
// listbox option per region core placed, so selection, focus and editing are
// the page's own and a selection change draws nothing again. Selection is by
// path. The layer is a roving-tabindex listbox, one Tab stop; Enter or a
// double-click edits the region's label in place. A region moves by dragging
// it or in a keyboard move mode (M, or the Move button): useMove.ts has both.
// An item dragged from the library (the sidebar, components/Library.tsx) is
// the same drag, added here with one history edit; Enter on an item adds it
// where "+ Region" does. The library reaches the canvas showing through
// canvasPort (screens/editor.ts), as it is drawn in another part of the window.

import { zoomStyle } from "../zoom.ts";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Files, Region, RegionBox } from "@c65llc/starboard-core";

import { dryEdit, getCore } from "../core.ts";
import { canvasFocus, canvasPort, saveStatus } from "../screens/editor.ts";
import { inkVars } from "../screens/inks.ts";
import { cssHex, isDark } from "../screens/surface.ts";
import { edit, stepped } from "../screens/history.ts";
import { insertValue, placeName } from "../screens/library.ts";
import type { Placeable } from "../screens/library.ts";
import { instanceHint, regionName, treeRows, widgetPartHint } from "../screens/logic.ts";
import { insertionTarget, sameTarget, targetedEdit, targetKey, targetSelection } from "../screens/target.ts";
import type { LayoutDocument, LayoutTarget } from "../screens/target.ts";
import { wireframeTheme } from "../state/theme.ts";
import { app } from "../store.ts";
import { newRegionName, useMove } from "./useMove.ts";
import type { Note } from "./useMove.ts";
import { dataUrl } from "./Wireframe.tsx";

/** A widget drawn to fit is not blown up far past its own size, only enough to work on, in pixels. */
const FITTED_WIDGET_LEAST = 280;

interface Props {
  files: Files;
  document: LayoutDocument;
  target: LayoutTarget;
  formFactor: string;
  /** The screen state to draw it in; absent or "" is its first. A region the state hides has no box to select. */
  state?: string | undefined;
  /** The path of the layout's root: "" or `layouts.<formFactor>`. */
  root: string;
  /** The layout shown: what the regions' boxes are looked up in. */
  layout: Region[];
  /** The selected region's path. */
  selected?: string | undefined;
  onSelect(path?: string): void;
  zoom?: number | undefined;
  onLabel?: ((path: string, label: string | null) => void) | undefined;
}

type Drawn =
  | { key: string; files: Files; theme: string; surface: string; src: string; alt: string; width: number; height: number; root: RegionBox; boxes: RegionBox[] }
  | { key: string; error: string };

/** percent is v/of as a CSS percentage. */
const percent = (v: number, of: number) => `${(v / of) * 100}%`;

/** What is said when a label edit ends because its region changed under it. */
const LABEL_GONE = "Label not changed: the region changed in the files while you were editing it";

/** isRegion reports whether region is the one a label edit began on: its name, kind and label alike. */
const isRegion = (start: { name: string; kind: string; label: string }, region: Region) =>
  region.name === start.name && region.kind === start.kind && region.label === start.label;

/** The label field's least size: a narrow region's field is this wide, kept inside the stage. */
const LABEL_MIN_W = "96px";
const LABEL_MIN_H = "28px";

/** The canvas ground under the stage (--bg-canvas, src/generated/chrome.css) for the colour scheme showing: a translucent surface is judged over it. */
function useChrome(): string {
  const read = () => cssHex(getComputedStyle(document.documentElement).getPropertyValue("--bg-canvas"));
  const [chrome, setChrome] = useState(read);
  useEffect(() => {
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const change = () => setChrome(read());
    scheme.addEventListener("change", change);
    return () => scheme.removeEventListener("change", change);
  }, []);
  return chrome;
}

export function Canvas({ files, document, target, formFactor, state = "", root, layout, selected, onSelect, onLabel, zoom }: Props) {
  const key = `${targetKey(target)}\u0000${formFactor}\u0000${state}`;
  const title = document.title || document.id;
  const alt = target.widget === undefined ? `Wireframe of ${document.id} on ${formFactor}${state ? ` in ${state}` : ""}` : `Wireframe of widget ${document.id}`;
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const chrome = useChrome();
  // The wireframe theme this is drawn in; themeKey changes when, and only when, it does. A new theme
  // moves the boxes (padding and type size change), so it outdates a drawing as new files do.
  const themeKey = wireframeTheme.key.value;
  const [focused, setFocused] = useState<string | undefined>(undefined);
  const [editing, setEditing] = useState<string | undefined>(undefined);
  const layer = useRef<HTMLDivElement>(null);
  // What a move ended in, said while the selection it is about is the one selected.
  const [note, setNote] = useState<Note | null>(null);
  const [, redraw] = useState(0);
  // Library items asked for while the drawing is stale or an add is still saving: each is added in
  // turn once the one before it is drawn, so it lands after it, selected, with a name of its own.
  const queued = useRef<Placeable[]>([]);
  const adding = useRef(false);
  // The path to focus once its option is drawn: a moved region, at its new place.
  const refocus = useRef<string | undefined>(undefined);
  // The region whose label is being edited, as it was when the edit began.
  const editStart = useRef<{ path: string; files: Files; name: string; kind: string; label: string } | null>(null);

  useEffect(() => {
    let live = true;
    const core = getCore();
    const theme = wireframeTheme.theme.peek() ?? undefined;
    const drawing = target.widget === undefined ? core.renderLayout(files, target.screen, formFactor, theme, state || undefined) : core.renderWidgetLayout(files, target.widget, theme);
    drawing.then((r) => live && setDrawn({ key, files, theme: themeKey, surface: r.surface, src: dataUrl(r.svg), alt, width: r.width, height: r.height, root: r.root, boxes: r.regions }))
      .catch((err: unknown) => live && setDrawn({ key, error: err instanceof Error ? err.message : String(err) }));
    return () => {
      live = false;
    };
  }, [files, target.screen, target.widget, formFactor, state, key, alt, themeKey]);

  const byPath = useMemo(() => new Map(treeRows(layout).map((r) => [r.region.path, r.region])), [layout]);
  // The regions core drew, in tree order, that the layout still has: until a
  // redraw arrives after an edit the boxes may name one it no longer does.
  // Only a drawing of this screen, on this form factor, of these files has
  // boxes that mean anything: while the next one renders the last image stays,
  // but nothing on it can be hit.
  // A drawing of another screen or form factor is inert; one of earlier files
  // keeps its options (so focus stays where it is) but they answer nothing
  // until the redraw arrives, as paths may have moved under them.
  const other = !drawn || drawn.key !== key;
  const stale = other || ("files" in drawn && (drawn.files !== files || drawn.theme !== themeKey));
  const options = useMemo(() => {
    if (!drawn || other || !("boxes" in drawn)) return [];
    return drawn.boxes.flatMap((box) => {
      const region = box.shown ? byPath.get(box.path) : undefined;
      return region ? [{ box, region }] : [];
    });
  }, [drawn, other, byPath]);

  const movable = useMemo(() => new Set(treeRows(layout)
    .filter((row) => row.movable && (target.widget === undefined || row.region.path !== "layout[0]"))
    .map((row) => row.region.path)), [layout, target.widget]);
  // What the handlers below see, which outlive a render.
  const context = { files, document, target, root, layout, stale, byPath, movable, editing, selected, drawing: drawn && "boxes" in drawn ? drawn : null };
  const ctx = useRef(context);
  ctx.current = context;

  const has = (p: string | undefined) => p !== undefined && options.some((o) => o.box.path === p);
  const active = has(focused) ? focused : has(selected) ? selected : options[0]?.box.path;

  // A label edit does not outlive its region, nor the screen it was on. When
  // the files change under it (an agent, the editor, the desktop app) and
  // its path now names another region, it ends, and says so: committing it
  // would label that other region.
  useEffect(() => {
    if (editing === undefined) return;
    const region = byPath.get(editing);
    if (!region) {
      editStart.current = null;
      setEditing(undefined);
    } else if (editStart.current && !isRegion(editStart.current, region)) {
      editStart.current = null;
      setEditing(undefined);
      setNote({ text: LABEL_GONE, at: editing });
    }
  }, [editing, byPath]);
  useEffect(() => {
    setEditing(undefined);
    setFocused(undefined);
    queued.current = [];
  }, [key]);

  const { move, moving, turn, suppressClick, verdict, enterMove, onMoveKey, beginDrag, endMove } = useMove({
    context: ctx.current,
    scope: `${key}\u0000${themeKey}`,
    layer,
    dryRun: (op) => dryEdit(ctx.current.files, [op]),
    save: edit,
    project: () => app.reads.value,
    select: onSelect,
    say: setNote,
    focus: (path) => {
      setFocused(path);
      focusOption(path);
    },
    // A move is a new thing asked for: what was waiting is not added after it.
    began: () => {
      queued.current = [];
    },
    moved: (path) => {
      refocus.current = path;
    },
    insert: (place, slot, project) => void insert(place, slot.into, slot.index, slot.path, project),
  });

  // A moved region takes focus at its new place once it is drawn.
  useEffect(() => {
    const path = refocus.current;
    if (path !== undefined && has(path) && !stale) {
      refocus.current = undefined;
      setFocused(path);
      focusOption(path);
    }
  });

  // An undo or redo made from the canvas puts focus back on the selection it
  // restores, once this screen's drawing of the files it wrote is here.
  const wantFocus = canvasFocus.value;
  useEffect(() => {
    if (!wantFocus || !sameTarget(wantFocus, target) || stale) return;
    canvasFocus.value = null;
    const path = has(wantFocus.path) ? wantFocus.path : options[0]?.box.path;
    if (path === undefined) return;
    setFocused(path);
    focusOption(path);
  });

  // What a move or an add said is about the edit it made: an undo or redo
  // takes it back, and a selection elsewhere is not what it is about.
  const steps = stepped.value;
  useEffect(() => setNote(null), [steps]);
  useEffect(() => setNote((n) => (n && n.at !== selected ? null : n)), [selected]);

  /** insert adds what place places at path (index of into's children), selects it, and says so once it is saved. */
  const insert = async (place: Placeable, into: string, index: number, path: string, project = app.reads.value) => {
    const c = ctx.current;
    const own = ++turn.current;
    const name = newRegionName(c.document, placeName(place));
    const before = targetSelection(c.target, c.selected);
    setNote(null);
    onSelect(path);
    const outcome = await edit([targetedEdit(c.target, { op: "insertRegion", path: into, index, value: insertValue(place, name) })], {
      before,
      after: targetSelection(c.target, path),
    });
    // Left, or begun a move, or another project opened meanwhile: nothing here is about what is shown now.
    if (turn.current !== own || project !== app.reads.value) return;
    if (outcome === "saved" || outcome === "pending") setNote({ text: place.widget !== undefined ? `Added ${name}, an instance of ${place.widget}` : `Added ${name}`, at: path });
    else {
      queued.current = []; // the next would not land where it was asked for
      onSelect(c.selected);
      setNote({ text: "Not added", at: c.selected });
    }
  };

  /**
   * addPlace is Enter on a library item: what it places goes where "+ Region"
   * puts a region. Asked again before the last add is saved and drawn (two
   * quick Enters), it is queued, not dropped: the user asked for two.
   */
  const addPlace = (place: Placeable): boolean => {
    const c = ctx.current;
    if (c.editing !== undefined || moving.current) return false;
    if (c.stale || adding.current) {
      queued.current.push(place);
      return true;
    }
    const at = insertionTarget(c.target, c.layout, c.root, c.selected, c.drawing?.boxes ?? []);
    if (!at) {
      const text = "Not added: this widget has one root. Change its root to a container or edit the referenced widget, then add the region.";
      saveStatus.value = text;
      setNote({ text, at: c.selected });
      return false;
    }
    adding.current = true;
    void insert(place, at.into, at.index, at.path).finally(() => {
      adding.current = false;
      redraw((n) => n + 1); // draw again, so a queued add goes on once this one is drawn
    });
    return true;
  };
  // The next queued add, once the last is saved and drawn.
  useEffect(() => {
    const next = queued.current[0];
    if (next === undefined || stale || adding.current || moving.current || editing !== undefined) return;
    queued.current = queued.current.slice(1);
    addPlace(next);
  });

  const onPointerDown = (e: PointerEvent, path: string) => {
    suppressClick.current = false;
    if (!ctx.current.movable.has(path)) return;
    beginDrag(e, { path });
  };

  // The library's way in: its items add here, and its presses become this canvas's drags.
  const port = useRef({ add: addPlace, drag: (place: Placeable, e: PointerEvent) => beginDrag(e, { path: "", ...place }) });
  port.current.add = addPlace;
  port.current.drag = (place, e) => beginDrag(e, { path: "", ...place });
  useEffect(() => {
    const mine = { add: (p: Placeable) => port.current.add(p), drag: (p: Placeable, e: PointerEvent) => port.current.drag(p, e) };
    canvasPort.value = mine;
    return () => {
      if (canvasPort.value === mine) canvasPort.value = null;
    };
  }, []);

  const focusOption = (path: string) =>
    layer.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`)?.focus();

  const go = (at: number) => {
    if (stale) return;
    const o = options[Math.max(0, Math.min(options.length - 1, at))];
    if (!o) return;
    setFocused(o.box.path);
    focusOption(o.box.path);
    onSelect(o.box.path);
  };

  const onKeyDown = (e: KeyboardEvent, at: number) => {
    if (moving.current?.mode === "key") return onMoveKey(e);
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    let handled = true;
    if (e.key === "ArrowUp" || e.key === "ArrowLeft") go(at - 1);
    else if (e.key === "ArrowDown" || e.key === "ArrowRight") go(at + 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(options.length - 1);
    else if (e.key === "Escape") {
      if (!stale) onSelect(undefined);
    }
    else if (e.key === "Enter") startEditing(options[at]?.box.path);
    else if ((e.key === "m" || e.key === "M") && !e.shiftKey && movable.has(options[at]?.box.path ?? "")) enterMove(options[at]?.box.path);
    else handled = false;
    if (handled) e.preventDefault();
  };

  const startEditing = (path: string | undefined) => {
    if (path === undefined || stale) return;
    const region = byPath.get(path);
    if (!region) return;
    setFocused(path);
    onSelect(path);
    if (region.widget || region.inWidget) {
      // An instance's label is its widget's: the inspector says how to change it.
      setNote({ text: region.widget ? instanceHint(region.widget) : widgetPartHint(region.inWidget), at: path });
      return;
    }
    setNote(null);
    editStart.current = { path, files, name: region.name, kind: region.kind, label: region.label };
    setEditing(path);
  };

  /** finish ends the label edit, committing text unless it is null, and puts focus back on the option. */
  const finish = (path: string, text: string | null, refocus: boolean) => {
    const start = editStart.current;
    // Ended already: the files changed under it (see above).
    if (!start || start.path !== path) return;
    editStart.current = null;
    setEditing(undefined);
    if (refocus) {
      setFocused(path);
      focusOption(path);
    }
    const c = ctx.current;
    const region = c.byPath.get(path);
    if (text === null || !region) return;
    if (c.files !== start.files && !isRegion(start, region)) {
      setNote({ text: LABEL_GONE, at: path });
      return;
    }
    const label = text.trim();
    if (label === (region.label || "")) return;
    if (onLabel) onLabel(path, label || null);
    else void edit([targetedEdit(c.target, { op: "set", path, key: "label", value: label || null })]);
  };

  const selectedRegion = selected ? byPath.get(selected) : undefined;
  const editingRegion = editing !== undefined ? byPath.get(editing) : undefined;
  const editingBox = options.find((o) => o.box.path === editing)?.box;
    const hovered = move?.slots[move.hover];
  const hoveredVerdict = verdict(hovered);
  const refusal = hoveredVerdict?.state === "refused" ? hoveredVerdict.message : "";
  const moved = move ? byPath.get(move.path) : undefined;
  /** named is how a region is said: with its place among the regions of its name, when it shares it, so selecting one after another is news. */
  const named = (region: Region, path: string) => {
    const same = [...byPath].filter(([, r]) => regionName(r) === regionName(region)).map(([p]) => p);
    return same.length > 1 ? `${regionName(region)} (${same.indexOf(path) + 1} of ${same.length})` : regionName(region);
  };
  // What a screen reader is told as the mode changes.
  const said = move
    ? move.mode === "drag"
      ? refusal
        ? `Can't ${move.kind !== undefined ? "add" : "move"} here: ${refusal}`
        : move.kind !== undefined
          ? `Adding ${move.widget ?? move.kind}`
          : `Moving ${moved ? regionName(moved) : "the region"}`
      : hovered
        ? `${hovered.label}${refusal ? ` — can't move here: ${refusal}` : ""}`
        : `Moving ${moved ? regionName(moved) : "the region"}. Arrow keys choose a place, Enter moves it here, Escape cancels.`
    : note && note.at === selected
      ? note.text
      : editingRegion
        ? `Editing the label of ${regionName(editingRegion)}`
        : selectedRegion && selected !== undefined
          ? `Selected ${named(selectedRegion, selected)}`
          : "";
  const canMove = !stale && !move && editing === undefined && selected !== undefined && has(selected) && movable.has(selected);

  return (
    <figure class={move ? "canvas canvas--moving" : "canvas"} data-root={root} data-fixed-zoom={zoom === undefined ? undefined : ""}
      style={drawn && "width" in drawn
        ? { ...zoomStyle(drawn.width, drawn.height, zoom), ...(target.widget !== undefined && zoom === undefined ? { maxWidth: Math.max(FITTED_WIDGET_LEAST, drawn.width * 1.25) } : {}) }
        : undefined}>
      {drawn && "src" in drawn ? (
        <div
          class="canvas__stage"
          inert={other}
          aria-busy={stale ? "true" : undefined}
          data-surface={isDark(drawn.surface, chrome) ? "dark" : "light"}
          style={{ ...inkVars, backgroundColor: drawn.surface }}
        >
          <img class="canvas__image" src={drawn.src} alt={drawn.alt} />
          {layout.length === 0 && !move ? <p class="canvas__blank">Drag a region here from the library, or choose one there and press Enter.</p> : null}
          <div
            class="canvas__layer"
            role="listbox"
            aria-label={target.widget === undefined ? `Regions of ${title} on ${formFactor}` : `Regions of widget ${title}`}
            ref={layer}
            onClick={(e) => {
              if (e.target === e.currentTarget && !stale) onSelect(undefined);
            }}
            onFocusOut={(e) => {
              // A keyboard move belongs to the canvas's focus: leaving it cancels.
              if (moving.current?.mode === "key" && !layer.current?.contains(e.relatedTarget as Node | null)) endMove("Not moved");
            }}
          >
            {options.map(({ box, region }, at) => (
              <div
                key={box.path}
                role="option"
                class={move?.path === box.path ? "canvas__region canvas__region--moving" : "canvas__region"}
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
                onPointerDown={(e) => onPointerDown(e, box.path)}
                onClick={() => {
                  if (suppressClick.current) {
                    suppressClick.current = false;
                    return;
                  }
                  if (stale) return;
                  setFocused(box.path);
                  onSelect(box.path);
                }}
                onDblClick={() => startEditing(box.path)}
                onFocus={() => setFocused(box.path)}
                onKeyDown={(e) => onKeyDown(e, at)}
              />
            ))}
          </div>
          {hovered ? (
            <div
              class={`canvas__drop canvas__drop--${hovered.line.y1 === hovered.line.y2 ? "h" : "v"}${
                hoveredVerdict?.state === "refused" ? " canvas__drop--invalid" : hoveredVerdict?.state === "ok" ? "" : " canvas__drop--pending"
              }`}
              aria-hidden="true"
              data-into={hovered.into}
              data-index={hovered.index}
              style={{
                left: percent(hovered.line.x1, drawn.width),
                top: percent(hovered.line.y1, drawn.height),
                width: percent(hovered.line.x2 - hovered.line.x1, drawn.width),
                height: percent(hovered.line.y2 - hovered.line.y1, drawn.height),
              }}
            />
          ) : null}
          {hovered && refusal ? (
            // Core's reason, beside the line, for whoever cannot tell its red: the live region says it too.
            <p
              class={`canvas__refusal${hovered.line.y1 / drawn.height > 0.7 ? " canvas__refusal--above" : ""}`}
              aria-hidden="true"
              style={{ top: percent(hovered.line.y1, drawn.height) }}
            >
              Can't {move?.kind !== undefined ? "add" : "move"} here: {refusal}
            </p>
          ) : null}
          {editingRegion && editingBox ? (
            <LabelInput
              key={editingBox.path}
              name={regionName(editingRegion)}
              value={editingRegion.label || ""}
              style={labelBox(editingBox, drawn)}
              onDone={(text, refocus) => finish(editingBox.path, text, refocus)}
            />
          ) : null}
        </div>
      ) : drawn && drawn.key === key && "error" in drawn ? (
        <p class="canvas__note canvas__note--error">The wireframe could not be drawn: {drawn.error}</p>
      ) : (
        <p class="canvas__note">Drawing the wireframe…</p>
      )}
      <figcaption>
        <button type="button" class="button button--small canvas__move" disabled={!canMove} onClick={() => enterMove(selected)}>
          Move
        </button>
        <span>{target.widget === undefined ? formFactor : "Shared widget definition"} · generated from screens.yaml</span>
      </figcaption>
      <div class="visually-hidden" role="status">
        {said}
      </div>
    </figure>
  );
}

/**
 * labelBox places the label field over box, at least LABEL_MIN_W by
 * LABEL_MIN_H, and moved left (or up) as far as it takes to stay inside the
 * stage: a narrow region at the right edge has its field end at that edge.
 */
function labelBox(box: RegionBox, of: { width: number; height: number }): Record<string, string> {
  const w = `min(100%, max(${percent(box.w, of.width)}, ${LABEL_MIN_W}))`;
  const h = `min(100%, max(${percent(box.h, of.height)}, ${LABEL_MIN_H}))`;
  return {
    left: `max(0px, min(${percent(box.x, of.width)}, 100% - ${w}))`,
    top: `max(0px, min(${percent(box.y, of.height)}, 100% - ${h}))`,
    width: w,
    height: h,
  };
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
      onBlur={(e) => finish(e.currentTarget.value, false)}
    />
  );
}
