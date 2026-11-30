// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen's wireframe as a canvas: core's drawing as an <img> (never
// inlined: labels are user content), and over it an HTML hit layer, one
// listbox option per region core placed, so selection, focus and editing are
// the page's own and a selection change draws nothing again. Selection is by
// path. The layer is a roving-tabindex listbox, one Tab stop; Enter or a
// double-click edits the region's label in place. A region moves by dragging
// it (by touch, once held still: a touch that moves at once scrolls the
// page), or in a keyboard move mode (M, or the Move button): both ask core, as a
// dry run, whether a place is allowed before showing it so, and move it with
// one history edit. Where a drop can land is screens/canvas.ts's. A kind
// dragged from the palette (above the canvas) is the same drag: it lands in
// the same places, is asked of core the same way (as an insert) and is added
// with one history edit; the palette's buttons add a region where "+ Region"
// does.

import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { EditOp, Files, Region, RegionBox, Screen } from "@c65llc/starboard-core";

import { dryEdit, getCore } from "../core.ts";
import { pathAfterMove, slotAt, slots } from "../screens/canvas.ts";
import type { Slot } from "../screens/canvas.ts";
import { dryRuns } from "../screens/dryrun.ts";
import { canvasFocus } from "../screens/editor.ts";
import { inkVars } from "../screens/inks.ts";
import { isDark } from "../screens/surface.ts";
import { edit, stepped } from "../screens/history.ts";
import { insertAt, regionName, treeRows, uniqueName } from "../screens/logic.ts";
import { wireframeTheme } from "../state/theme.ts";
import { app } from "../store.ts";
import { Palette } from "./Palette.tsx";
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
  /** The kinds the palette offers (the registry's); none, no palette. */
  kinds?: string[];
}

type Drawn =
  | { key: string; files: Files; theme: string; surface: string; src: string; alt: string; width: number; height: number; root: RegionBox; boxes: RegionBox[] }
  | { key: string; error: string };

/** percent is v/of as a CSS percentage. */
const percent = (v: number, of: number) => `${(v / of) * 100}%`;

/**
 * A move in progress, by pointer or keyboard: the slots it can go to and the
 * one chosen (-1: none). A kind dragged from the palette is a move with a
 * kind and no path: it adds a region instead.
 */
interface Move {
  mode: "drag" | "key";
  path: string;
  kind?: string;
  slots: Slot[];
  hover: number;
}

/** What is said when a label edit ends because its region changed under it. */
const LABEL_GONE = "Label not changed: the region changed in the files while you were editing it";

/** isRegion reports whether region is the one a label edit began on: its name, kind and label alike. */
const isRegion = (start: { name: string; kind: string; label: string }, region: Region) =>
  region.name === start.name && region.kind === start.kind && region.label === start.label;

/** How far a pointer travels before a press on a region is a drag. */
const DRAG_PX = 4;

/**
 * How long a touch holds still on a region before it picks the region up.
 * Until then the page is the browser's to scroll: a touch that travels more
 * than TOUCH_SLOP_PX first is a scroll, and the region stays where it is.
 */
const LONG_PRESS_MS = 400;
const TOUCH_SLOP_PX = 8;

/** The label field's least size: a narrow region's field is this wide, kept inside the stage. */
const LABEL_MIN_W = "96px";
const LABEL_MIN_H = "28px";

/** The answers for a place, by key: an insert's apart from a move's. */
const slotKey = (m: { kind?: string | undefined }, s: Slot) => `${m.kind !== undefined ? "insert" : "move"}|${s.into}|${s.index}`;

/** The page's ground, under the stage, as tokens.css has it for the colour scheme showing: a translucent surface is judged over it. */
function useChrome(): string {
  const read = () => getComputedStyle(document.documentElement).getPropertyValue("--color-ground").trim() || "#ffffff";
  const [chrome, setChrome] = useState(read);
  useEffect(() => {
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const change = () => setChrome(read());
    scheme.addEventListener("change", change);
    return () => scheme.removeEventListener("change", change);
  }, []);
  return chrome;
}

export function Canvas({ files, screen, formFactor, root, layout, selected, onSelect, kinds }: Props) {
  const key = `${screen.id}\u0000${formFactor}`;
  const title = screen.title || screen.id;
  const alt = `Wireframe of ${screen.id} on ${formFactor}`;
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const chrome = useChrome();
  // The wireframe theme this is drawn in; themeKey changes when, and only when, it does. A new theme
  // moves the boxes (padding and type size change), so it outdates a drawing as new files do.
  const themeKey = wireframeTheme.key.value;
  const [focused, setFocused] = useState<string | undefined>(undefined);
  const [editing, setEditing] = useState<string | undefined>(undefined);
  const layer = useRef<HTMLDivElement>(null);
  const [move, setMove] = useState<Move | null>(null);
  // What a move ended in, said while the selection it is about is the one selected.
  const [note, setNote] = useState<{ text: string; at: string | undefined } | null>(null);
  const [, setVerdicts] = useState(0);
  // The move as the window's pointer handlers see it, which outlive a render.
  const moving = useRef<Move | null>(null);
  // Which move or drop is current. A drop waiting on core's answer saves only if
  // this is still the number it took: ending, cancelling or replacing a move changes it.
  const turn = useRef(0);
  // Core's answers for this move, by place; a new set starts each move and when the files change.
  const runs = useMemo(
    () =>
      dryRuns<EditOp>(
        (op) => dryEdit(ctx.current.files, [op]),
        () => setVerdicts((n) => n + 1),
      ),
    [],
  );
  const drag = useRef<{ path: string; kind?: string; x: number; y: number; id: number; el: HTMLElement; started: boolean; cancelled: boolean; off(): void } | null>(null);
  // Palette kinds asked for while the drawing is stale or an add is still saving: each is added in
  // turn once the one before it is drawn, so it lands after it, selected, with a name of its own.
  const queued = useRef<string[]>([]);
  const adding = useRef(false);
  const suppressClick = useRef(false);
  // The path to focus once its option is drawn: a moved region, at its new place.
  const refocus = useRef<string | undefined>(undefined);
  // The region whose label is being edited, as it was when the edit began.
  const editStart = useRef<{ path: string; files: Files; name: string; kind: string; label: string } | null>(null);

  useEffect(() => {
    let live = true;
    getCore()
      .renderLayout(files, screen.id, formFactor, wireframeTheme.theme.peek() ?? undefined)
      .then((r) => live && setDrawn({ key, files, theme: themeKey, surface: r.surface, src: dataUrl(r.svg), alt, width: r.width, height: r.height, root: r.root, boxes: r.regions }))
      .catch((err: unknown) => live && setDrawn({ key, error: err instanceof Error ? err.message : String(err) }));
    return () => {
      live = false;
    };
  }, [files, screen.id, formFactor, key, alt, themeKey]);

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

  const movable = useMemo(() => new Set(treeRows(layout).filter((r) => r.movable).map((r) => r.region.path)), [layout]);
  const ctx = useRef({ files, screen, root, drawn, layout, stale, byPath, movable, editing, selected });
  ctx.current = { files, screen, root, drawn, layout, stale, byPath, movable, editing, selected };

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

  const put = (m: Move | null) => {
    moving.current = m;
    if (m) queued.current = []; // a move is a new thing asked for: what was waiting is not added after it
    setMove(m);
  };
  const fresh = () => runs.reset();
  /** endMove leaves the move, and says how it ended. */
  const endMove = (said: string, at: string | undefined = ctx.current.selected) => {
    turn.current++;
    put(null);
    setNote({ text: said, at });
  };
  // What the move was about is gone with the files it was asked of, and with the screen.
  useEffect(() => {
    fresh();
    if (moving.current) endMove("Not moved");
  }, [files, key, themeKey]);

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
    if (!wantFocus || wantFocus.screen !== screen.id || stale) return;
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

  /** The edit a move asks of core, and a drop makes: the region moved, or a new one of the palette's kind added. */
  const opFor = (m: { path: string; kind?: string | undefined }, slot: Slot): EditOp => {
    const c = ctx.current;
    if (m.kind === undefined) return { op: "moveRegionTo", screen: c.screen.id, path: m.path, to: slot.into, index: slot.index };
    return { op: "insertRegion", screen: c.screen.id, path: slot.into, index: slot.index, value: { region: nameFor(m.kind), kind: m.kind } };
  };
  /** nameFor is a name for a new region of kind that no region of the screen's layouts has. */
  const nameFor = (kind: string) => uniqueName([ctx.current.screen.layout, ...Object.values(ctx.current.screen.layouts)], kind);

  /** check asks core, without saving, whether m may go to slot; each place is asked once a move. */
  const check = (m: Move, slot: Slot) => runs.check(slotKey(m, slot), opFor(m, slot));

  /** choose points a move at one of its slots, and asks core about it. */
  const choose = (m: Move, hover: number) => {
    put({ ...m, hover });
    const slot = m.slots[hover];
    if (slot) void check(m, slot);
  };

  /** drop moves path to slot if core allows it, and otherwise leaves everything as it is. */
  const drop = async (m: Move, slot: Slot) => {
    const files0 = ctx.current.files;
    const project = app.reads.value;
    const mine = ++turn.current;
    const verdict = await check(m, slot);
    // Cancelled, ended or replaced while core was answering (or the canvas left, or another
    // project opened): a late answer changes nothing and says nothing.
    if (turn.current !== mine || project !== app.reads.value) return;
    if (verdict.state !== "ok" || ctx.current.files !== files0) {
      endMove(m.kind !== undefined ? "Not added" : "Not moved");
      return;
    }
    const c = ctx.current;
    if (m.kind !== undefined) {
      put(null);
      void insert(m.kind, slot.into, slot.index, slot.path, project);
      return;
    }
    const path = m.path;
    const after = pathAfterMove(path, slot.into, slot.index, c.root);
    endMove(`Moved ${c.byPath.get(path) ? regionName(c.byPath.get(path) as Region) : "the region"}`, after);
    const own = turn.current;
    // As the tree's moves do: select the new path first, and take it back if nothing was saved.
    const before = { screen: c.screen.id, region: path };
    onSelect(after);
    const outcome = await edit([opFor(m, slot)], { before, after: { screen: c.screen.id, region: after } });
    // Left, or begun another move, or another project opened meanwhile: the selection is not ours to restore.
    if (turn.current !== own || project !== app.reads.value) return;
    if (outcome === "saved" || outcome === "pending") refocus.current = after;
    else onSelect(path);
  };

  /** insert adds a region of kind at path (index of into's children), selects it, and says so once it is saved. */
  const insert = async (kind: string, into: string, index: number, path: string, project = app.reads.value) => {
    const c = ctx.current;
    const own = ++turn.current;
    const name = nameFor(kind);
    const before = { screen: c.screen.id, ...(c.selected !== undefined ? { region: c.selected } : {}) };
    setNote(null);
    onSelect(path);
    const outcome = await edit([{ op: "insertRegion", screen: c.screen.id, path: into, index, value: { region: name, kind } }], {
      before,
      after: { screen: c.screen.id, region: path },
    });
    // Left, or begun a move, or another project opened meanwhile: nothing here is about what is shown now.
    if (turn.current !== own || project !== app.reads.value) return;
    if (outcome === "saved" || outcome === "pending") setNote({ text: `Added ${name}`, at: path });
    else {
      queued.current = []; // the next would not land where it was asked for
      onSelect(c.selected);
      setNote({ text: "Not added", at: c.selected });
    }
  };

  /**
   * addKind is the palette's button: a region of kind goes where "+ Region"
   * puts one. Pressed again before the last add is saved and drawn (two
   * quick clicks), it is queued, not dropped: the user asked for two.
   */
  const addKind = (kind: string) => {
    const c = ctx.current;
    if (c.editing !== undefined || moving.current) return;
    if (c.stale || adding.current) {
      queued.current.push(kind);
      return;
    }
    const rows = treeRows(c.layout);
    const at = insertAt(rows, rows.find((r) => r.region.path === c.selected), c.root, c.layout.length);
    adding.current = true;
    void insert(kind, at.into, at.index, at.path).finally(() => {
      adding.current = false;
      setVerdicts((n) => n + 1); // draw again, so a queued add goes on once this one is drawn
    });
  };
  // The next queued add, once the last is saved and drawn.
  useEffect(() => {
    const next = queued.current[0];
    if (next === undefined || stale || adding.current || moving.current || editing !== undefined) return;
    queued.current = queued.current.slice(1);
    addKind(next);
  });

  const enterMove = (path: string | undefined) => {
    const c = ctx.current;
    if (path === undefined || c.stale || c.editing !== undefined || !c.movable.has(path) || !c.drawn || !("boxes" in c.drawn)) return;
    fresh();
    turn.current++;
    setNote(null);
    setFocused(path);
    onSelect(path);
    put({ mode: "key", path, slots: slots({ root: c.drawn.root, regions: c.drawn.boxes }, c.layout, c.root, path).filter((s) => !s.inside), hover: -1 });
    focusOption(path);
  };

  const onMoveKey = (e: KeyboardEvent, m: Move) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const last = m.slots.length - 1;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") choose(m, Math.min(last, m.hover + 1));
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") choose(m, Math.max(0, m.hover - 1));
    else if (e.key === "Escape") endMove("Not moved");
    else if (e.key === "Enter") {
      const slot = m.slots[m.hover];
      if (slot) void drop(m, slot);
    } else if (e.key === "Tab") return;
    e.preventDefault();
  };

  const onPointerDown = (e: PointerEvent, path: string) => {
    suppressClick.current = false;
    if (!ctx.current.movable.has(path)) return;
    beginDrag(e, { path });
  };

  /** A kind of the palette pressed: dragged onto the canvas, it adds a region there. */
  const onPaletteDown = (kind: string, e: PointerEvent) => beginDrag(e, { path: "", kind });

  /**
   * beginDrag arms a press on a region (or a palette's kind): past DRAG_PX it
   * is a drag, which ends where the pointer is released. A touch on a region
   * is a drag only once held still for LONG_PRESS_MS: before that the page
   * scrolls as it would anywhere else. Once it is, the touch's moves are kept
   * from scrolling (touch-action is fixed when a touch begins, so the
   * stylesheet's touch-action: none while moving holds only for later ones).
   */
  const beginDrag = (e: PointerEvent, what: { path: string; kind?: string }) => {
    const { path, kind } = what;
    const c = ctx.current;
    if (e.button !== 0 || !e.isPrimary || c.stale || c.editing !== undefined || moving.current || drag.current) return;
    const touch = e.pointerType === "touch" && kind === undefined;
    const d = { path, x: e.clientX, y: e.clientY, id: e.pointerId, el: e.currentTarget as HTMLElement, started: false, cancelled: false, off: () => {} };
    /** start begins the drag, if the drawing still answers; false when it does not. */
    const start = (): boolean => {
      const now = ctx.current;
      if (now.stale || !now.drawn || !("boxes" in now.drawn)) return false;
      d.started = true;
      suppressClick.current = kind === undefined;
      try {
        d.el.setPointerCapture(d.id);
      } catch {
        // The pointer is gone: the window's own events still end the drag.
      }
      fresh();
      turn.current++;
      setNote(null);
      if (kind === undefined) onSelect(path);
      const geometry = { root: now.drawn.root, regions: now.drawn.boxes };
      put({
        mode: "drag",
        path,
        ...(kind !== undefined ? { kind } : {}),
        slots: kind !== undefined ? slots(geometry, now.layout, now.root) : slots(geometry, now.layout, now.root, path),
        hover: -1,
      });
      return true;
    };
    /** forget lets go of a press that never became a drag. */
    const forget = () => {
      d.off();
      if (drag.current === d) drag.current = null;
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== d.id || d.cancelled) return;
      const now = ctx.current;
      if (!d.started) {
        const far = Math.hypot(ev.clientX - d.x, ev.clientY - d.y);
        if (touch) {
          // Moved before the long press: a scroll, the browser's.
          if (far > TOUCH_SLOP_PX) forget();
          return;
        }
        if (far <= DRAG_PX || !start()) return;
      }
      const m = moving.current;
      const rect = layer.current?.getBoundingClientRect();
      if (!m || !rect || rect.width === 0 || rect.height === 0 || !now.drawn || !("boxes" in now.drawn)) return;
      const geometry = { root: now.drawn.root, regions: now.drawn.boxes };
      const slot = slotAt(geometry, m.slots, ((ev.clientX - rect.left) / rect.width) * now.drawn.width, ((ev.clientY - rect.top) / rect.height) * now.drawn.height);
      const hover = slot ? m.slots.indexOf(slot) : -1;
      if (hover !== m.hover) choose(m, hover);
    };
    const onEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== d.id) return;
      d.off();
      drag.current = null;
      try {
        d.el.releasePointerCapture(d.id);
      } catch {
        // Already released.
      }
      if (!d.started || d.cancelled) return;
      const m = moving.current;
      const slot = m?.slots[m.hover];
      if (m && slot && ev.type === "pointerup") void drop(m, slot);
      else endMove(kind !== undefined ? "Not added" : "Not moved");
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !d.started || d.cancelled) return;
      ev.preventDefault();
      ev.stopPropagation();
      d.cancelled = true;
      endMove(kind !== undefined ? "Not added" : "Not moved");
    };
    // A touch drag's moves are the drag's, not a scroll; nor is its long press a context menu.
    const onTouchMove = (ev: TouchEvent) => {
      if (d.started && ev.cancelable) ev.preventDefault();
    };
    const onMenu = (ev: Event) => ev.preventDefault();
    const timer = touch ? window.setTimeout(() => drag.current === d && !d.started && start(), LONG_PRESS_MS) : undefined;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    window.addEventListener("keydown", onKey, true);
    if (touch) {
      window.addEventListener("touchmove", onTouchMove, { passive: false });
      window.addEventListener("contextmenu", onMenu, true);
    }
    d.off = () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("contextmenu", onMenu, true);
    };
    drag.current = d;
  };
  // Leaving the canvas ends a drag begun on it, and every move, drop or add still waiting on
  // core: each saves only if its turn is still current, so a late answer finds it is not.
  useEffect(
    () => () => {
      drag.current?.off();
      turn.current++;
      runs.reset();
    },
    [runs],
  );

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
    if (moving.current?.mode === "key") return onMoveKey(e, moving.current);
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
    void edit([{ op: "set", screen: c.screen.id, path, key: "label", value: label || null }]);
  };

  const selectedRegion = selected ? byPath.get(selected) : undefined;
  const editingRegion = editing !== undefined ? byPath.get(editing) : undefined;
  const editingBox = options.find((o) => o.box.path === editing)?.box;
  const verdictOf = (s: Slot | undefined) => (s && move ? runs.verdict(slotKey(move, s)) : undefined);
  const hovered = move?.slots[move.hover];
  const hoveredVerdict = verdictOf(hovered);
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
          ? `Adding ${move.kind}`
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
    <figure class={move ? "canvas canvas--moving" : "canvas"} data-root={root}>
      {kinds && kinds.length > 0 ? <Palette kinds={kinds} onInsert={addKind} onDragStart={onPaletteDown} /> : null}
      {drawn && "src" in drawn ? (
        <div
          class="canvas__stage"
          inert={other}
          aria-busy={stale ? "true" : undefined}
          data-surface={isDark(drawn.surface, chrome) ? "dark" : "light"}
          style={{ ...inkVars, backgroundColor: drawn.surface }}
        >
          <img class="canvas__image" src={drawn.src} alt={drawn.alt} />
          <div
            class="canvas__layer"
            role="listbox"
            aria-label={`Regions of ${title} on ${formFactor}`}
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
      <figcaption>{formFactor} · generated from screens.yaml</figcaption>
      <div class="visually-hidden" role="status">
        {said}
      </div>
      <button type="button" class="button button--small canvas__move" disabled={!canMove} onClick={() => enterMove(selected)}>
        Move
      </button>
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
