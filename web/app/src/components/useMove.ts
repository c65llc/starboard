// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Moving a region on the canvas: the drag state machine and the keyboard move
// mode, apart from the canvas's drawing so they can be tested on their own. A
// region moves by dragging it (by touch, once held still: a touch that moves
// at once scrolls the page), or in a keyboard move mode (M, or the Move
// button): both ask core, as a dry run, whether a place is allowed before
// showing it so, and move it with one history edit. An item dragged from
// the library is the same drag: it lands in the same places and is asked of core
// the same way (as an insert); the canvas adds it. Where a drop can land is
// screens/canvas.ts's.

import { useEffect, useRef, useState } from "preact/hooks";
import type { RefObject } from "preact";
import type { EditOp, Files, Region, RegionBox } from "@c65llc/starboard-core";

import { pathAfterMove, slotAt, slots } from "../screens/canvas.ts";
import type { Slot } from "../screens/canvas.ts";
import { dryRuns } from "../screens/dryrun.ts";
import type { Verdict } from "../screens/dryrun.ts";
import { insertValue, placeName } from "../screens/library.ts";
import type { Placeable } from "../screens/library.ts";
import { regionName, uniqueName } from "../screens/logic.ts";
import { targetedEdit, targetKey, targetSelection } from "../screens/target.ts";
import type { LayoutDocument, LayoutTarget } from "../screens/target.ts";
import type { EditOutcome, Selection } from "../state.ts";

/** How far a pointer travels before a press on a region (or a library item) is a drag. */
export const DRAG_PX = 4;

/**
 * How long a touch holds still on a region before it picks the region up.
 * Until then the page is the browser's to scroll: a touch that travels more
 * than TOUCH_SLOP_PX first is a scroll, and the region stays where it is.
 */
export const LONG_PRESS_MS = 400;
export const TOUCH_SLOP_PX = 8;

/**
 * A move in progress, by pointer or keyboard: the slots it can go to and the
 * one chosen (-1: none). An item dragged from the library is a move with a
 * kind (and, for a widget, the widget) and no path: it adds a region instead.
 */
export interface Move {
  mode: "drag" | "key";
  path: string;
  kind?: string;
  /** The widget an instance is added of: a library widget's drag. */
  widget?: string;
  slots: Slot[];
  hover: number;
}

/** What a move ended in, said while the selection it is about (at) is the one selected. */
export interface Note {
  text: string;
  at: string | undefined;
}

/** The drawing a move's places are found on: core's boxes, in its own SVG units. */
export interface MoveDrawing {
  width: number;
  height: number;
  root: RegionBox;
  boxes: RegionBox[];
}

/** What the canvas shows now. Read when an event comes, as the window's handlers outlive a render. */
export interface MoveContext {
  files: Files;
  document: LayoutDocument;
  target: LayoutTarget;
  /** The path of the layout's root: "" or `layouts.<formFactor>`. */
  root: string;
  layout: Region[];
  /** The drawing that answers, or null while there is none (or it failed). */
  drawing: MoveDrawing | null;
  /** Whether the drawing is of other files, screen or theme than these: nothing on it answers. */
  stale: boolean;
  byPath: Map<string, Region>;
  movable: Set<string>;
  /** The region whose label is being edited: nothing moves meanwhile. */
  editing: string | undefined;
  selected: string | undefined;
}

export interface MoveOptions {
  context: MoveContext;
  /** What the drawing is of besides the files (screen, form factor, theme): a change ends a move, as new files do. */
  scope: string;
  /** The hit layer: a pointer's place is read against its box. */
  layer: RefObject<HTMLElement | null>;
  /** dryRun asks core, without saving, whether op is allowed: it rejects with core's refusal. */
  dryRun(op: EditOp): Promise<unknown>;
  /** save makes ops one history edit, with the selection before and after it. */
  save(ops: EditOp[], sel: { before: Selection; after: Selection }): Promise<EditOutcome>;
  /** project is the project open: a late answer saves nothing once another is. */
  project(): number;
  select(path: string | undefined): void;
  /** say is what is said of how a move went (null: nothing, a new move began). */
  say(note: Note | null): void;
  /** focus puts focus on a region's option. */
  focus(path: string): void;
  /** began is told a move began: library adds still queued are not added after it. */
  began(): void;
  /** moved is told a moved region was saved at path: it takes focus there once drawn. */
  moved(path: string): void;
  /** insert adds what a library item places at slot: a drop core allows. */
  insert(place: Placeable, slot: Slot, project: number): void;
}

export interface MoveApi {
  /** The move showing, or null. */
  move: Move | null;
  /** The move as the window's handlers see it, which outlive a render. */
  moving: RefObject<Move | null>;
  /**
   * Which move, drop or add is current. Whatever waits on core saves only if
   * this is still the number it took: ending, cancelling or replacing a move
   * changes it, and an add takes the next.
   */
  turn: { current: number };
  /** Whether the click that ends a drag on a region is the drag's, not a selection. */
  suppressClick: { current: boolean };
  /** verdict is what core said of the move showing going to slot. */
  verdict(slot: Slot | undefined): Verdict | undefined;
  /** enterMove begins a keyboard move of path. */
  enterMove(path: string | undefined): void;
  /** onMoveKey is a key in keyboard move mode. */
  onMoveKey(e: KeyboardEvent): void;
  /** beginDrag arms a press on a region, or on a library item (its kind, and widget for a widget). */
  beginDrag(e: PointerEvent, what: { path: string; kind?: string; widget?: string | undefined }): void;
  /** endMove leaves the move, and says how it ended. */
  endMove(said: string, at?: string): void;
}

/** The answers for a place, by key: an insert's apart from a move's. */
export const slotKey = (m: { kind?: string | undefined }, s: Slot) => `${m.kind !== undefined ? "insert" : "move"}|${s.into}|${s.index}`;

/** newRegionName is a name for a new region of kind that no region of the screen's layouts has. */
export const newRegionName = (document: LayoutDocument, kind: string) => uniqueName([document.layout, ...Object.values(document.layouts ?? {})], kind);

interface Press {
  path: string;
  x: number;
  y: number;
  id: number;
  el: HTMLElement;
  started: boolean;
  cancelled: boolean;
  off(): void;
}

export function useMove(options: MoveOptions): MoveApi {
  const o = useRef(options);
  o.current = options;
  const [move, setMove] = useState<Move | null>(null);
  const [, setVerdicts] = useState(0);
  const moving = useRef<Move | null>(null);
  const turn = useRef(0);
  const suppressClick = useRef(false);
  const drag = useRef<Press | null>(null);
  // Core's answers for this move, by place; a new set starts each move and when the files change.
  const [runs] = useState(() =>
    dryRuns<EditOp>(
      (op) => o.current.dryRun(op),
      () => setVerdicts((n) => n + 1),
    ),
  );

  const put = (m: Move | null) => {
    moving.current = m;
    setMove(m);
  };
  /** begin starts move m: a new set of answers, a new turn, and nothing said of the last. */
  const begin = (m: Move) => {
    runs.reset();
    turn.current++;
    o.current.say(null);
    o.current.began();
    put(m);
  };
  const endMove = (said: string, at: string | undefined = o.current.context.selected) => {
    turn.current++;
    put(null);
    o.current.say({ text: said, at });
  };
  // What the move was about is gone with the files it was asked of, and with the screen.
  useEffect(() => {
    runs.reset();
    if (moving.current) endMove("Not moved");
  }, [options.context.files, options.scope, targetKey(options.context.target)]);

  /** The edit a move asks of core, and a drop makes: the region moved, or a new one of the library item's added. */
  const opFor = (m: { path: string; kind?: string | undefined; widget?: string | undefined }, slot: Slot): EditOp => {
    const c = o.current.context;
    if (m.kind === undefined) return targetedEdit(c.target, { op: "moveRegionTo", path: m.path, to: slot.into, index: slot.index });
    const place = { kind: m.kind, widget: m.widget };
    return targetedEdit(c.target, { op: "insertRegion", path: slot.into, index: slot.index, value: insertValue(place, newRegionName(c.document, placeName(place))) });
  };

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
    const files0 = o.current.context.files;
    const project = o.current.project();
    const mine = ++turn.current;
    const verdict = await check(m, slot);
    // Cancelled, ended or replaced while core was answering (or the canvas left, or another
    // project opened): a late answer changes nothing and says nothing.
    if (turn.current !== mine || project !== o.current.project()) return;
    if (verdict.state !== "ok" || o.current.context.files !== files0) {
      endMove(m.kind !== undefined ? "Not added" : "Not moved");
      return;
    }
    const c = o.current.context;
    if (m.kind !== undefined) {
      put(null);
      o.current.insert(m.widget !== undefined ? { kind: m.kind, widget: m.widget } : { kind: m.kind }, slot, project);
      return;
    }
    const path = m.path;
    const after = pathAfterMove(path, slot.into, slot.index, c.root);
    const region = c.byPath.get(path);
    endMove(`Moved ${region ? regionName(region) : "the region"}`, after);
    const own = turn.current;
    // As the tree's moves do: select the new path first, and take it back if nothing was saved.
    const before = targetSelection(c.target, path);
    o.current.select(after);
    const outcome = await o.current.save([opFor(m, slot)], { before, after: targetSelection(c.target, after) });
    // Left, or begun another move, or another project opened meanwhile: the selection is not ours to restore.
    if (turn.current !== own || project !== o.current.project()) return;
    if (outcome === "saved" || outcome === "pending") o.current.moved(after);
    else o.current.select(path);
  };

  const enterMove = (path: string | undefined) => {
    const c = o.current.context;
    if (path === undefined || c.stale || c.editing !== undefined || !c.movable.has(path) || !c.drawing) return;
    o.current.select(path);
    begin({ mode: "key", path, slots: slots({ root: c.drawing.root, regions: c.drawing.boxes }, c.layout, c.root, path).filter((s) => !s.inside && (c.target.widget === undefined || s.into !== c.root)), hover: -1 });
    o.current.focus(path);
  };

  const onMoveKey = (e: KeyboardEvent) => {
    const m = moving.current;
    if (!m || e.altKey || e.ctrlKey || e.metaKey) return;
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

  /**
   * beginDrag arms a press on a region (or a library item): past DRAG_PX it
   * is a drag, which ends where the pointer is released. A touch on a region
   * is a drag only once held still for LONG_PRESS_MS: before that the page
   * scrolls as it would anywhere else. Once it is, the touch's moves are kept
   * from scrolling (touch-action is fixed when a touch begins, so the
   * stylesheet's touch-action: none while moving holds only for later ones).
   */
  const beginDrag = (e: PointerEvent, what: { path: string; kind?: string; widget?: string | undefined }) => {
    const { path, kind, widget } = what;
    const c = o.current.context;
    if (e.button !== 0 || !e.isPrimary || c.stale || c.editing !== undefined || moving.current || drag.current) return;
    const touch = e.pointerType === "touch" && kind === undefined;
    const d: Press = { path, x: e.clientX, y: e.clientY, id: e.pointerId, el: e.currentTarget as HTMLElement, started: false, cancelled: false, off: () => {} };
    /** start begins the drag, if the drawing still answers; false when it does not. */
    const start = (): boolean => {
      const now = o.current.context;
      if (now.stale || !now.drawing) return false;
      d.started = true;
      window.getSelection()?.removeAllRanges();
      suppressClick.current = kind === undefined;
      try {
        d.el.setPointerCapture(d.id);
      } catch {
        // The pointer is gone: the window's own events still end the drag.
      }
      if (kind === undefined) o.current.select(path);
      const geometry = { root: now.drawing.root, regions: now.drawing.boxes };
      begin({
        mode: "drag",
        path,
        ...(kind !== undefined ? { kind } : {}),
        ...(kind !== undefined && widget !== undefined ? { widget } : {}),
        slots: (kind !== undefined ? slots(geometry, now.layout, now.root) : slots(geometry, now.layout, now.root, path)).filter(slot => now.target.widget === undefined || slot.into !== now.root),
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
      if (!d.started) {
        const far = Math.hypot(ev.clientX - d.x, ev.clientY - d.y);
        if (touch) {
          // Moved before the long press: a scroll, the browser's.
          if (far > TOUCH_SLOP_PX) forget();
          return;
        }
        if (far <= DRAG_PX || !start()) return;
      }
      const now = o.current.context;
      const m = moving.current;
      const rect = o.current.layer.current?.getBoundingClientRect();
      if (!m || !rect || rect.width === 0 || rect.height === 0 || !now.drawing) return;
      const geometry = { root: now.drawing.root, regions: now.drawing.boxes };
      const slot = slotAt(geometry, m.slots, ((ev.clientX - rect.left) / rect.width) * now.drawing.width, ((ev.clientY - rect.top) / rect.height) * now.drawing.height);
      const hover = slot ? m.slots.indexOf(slot) : -1;
      if (hover !== m.hover) choose(m, hover);
    };
    /** overCanvas says whether a release at (x, y) is over the drawing: anywhere else drops nothing. */
    const overCanvas = (x: number, y: number) => {
      const rect = o.current.layer.current?.getBoundingClientRect();
      return !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    };
    /**
     * finish ends the press however the release reached us. The drop is
     * kept only when it was a release (not a cancel) over the canvas, with
     * a slot chosen; anything else ends the move unchanged. WebKit can lose
     * a captured pointer's pointerup when the drag began outside the canvas
     * (the library), so a mouse's mouseup and a lost capture end it too:
     * a drag must never be left running.
     */
    const finish = (release: boolean, x: number, y: number) => {
      if (drag.current !== d) return;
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
      if (m && slot && release && overCanvas(x, y)) void drop(m, slot);
      else endMove(kind !== undefined ? "Not added" : "Not moved");
    };
    const onEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== d.id) return;
      finish(ev.type === "pointerup", ev.clientX, ev.clientY);
    };
    // The fallbacks: a mouse's mouseup (when its pointerup never came), and a capture lost without one.
    const onMouseUp = (ev: MouseEvent) => {
      if (e.pointerType === "mouse" && ev.button === 0) finish(true, ev.clientX, ev.clientY);
    };
    const onLost = (ev: PointerEvent) => {
      if (ev.pointerId !== d.id) return;
      // A pointerup on its way comes first; only a capture lost with no release behind it ends the drag here.
      window.setTimeout(() => finish(false, ev.clientX, ev.clientY), 0);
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
    // A press that drags is not a text selection, nor a drag of one: left to
    // the browser, a drag from the library over the page selects its text,
    // and the next press there drags that selection (an HTML drag, which
    // takes the pointer: WebKit then sends no pointerup, and the move never ends).
    const onSelect = (ev: Event) => ev.preventDefault();
    const timer = touch ? window.setTimeout(() => drag.current === d && !d.started && start(), LONG_PRESS_MS) : undefined;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    window.addEventListener("mouseup", onMouseUp);
    d.el.addEventListener("lostpointercapture", onLost);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("selectstart", onSelect, true);
    window.addEventListener("dragstart", onSelect, true);
    if (touch) {
      window.addEventListener("touchmove", onTouchMove, { passive: false });
      window.addEventListener("contextmenu", onMenu, true);
    }
    d.off = () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      window.removeEventListener("mouseup", onMouseUp);
      d.el.removeEventListener("lostpointercapture", onLost);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("selectstart", onSelect, true);
      window.removeEventListener("dragstart", onSelect, true);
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

  return {
    move,
    moving,
    turn,
    suppressClick,
    verdict: (s) => (s && move ? runs.verdict(slotKey(move, s)) : undefined),
    enterMove,
    onMoveKey,
    beginDrag,
    endMove,
  };
}
