// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen's wireframe as a canvas: core's drawing as an <img> (never
// inlined: labels are user content), and over it an HTML hit layer, one
// listbox option per region core placed, so selection, focus and editing are
// the page's own and a selection change draws nothing again. Selection is by
// path. The layer is a roving-tabindex listbox, one Tab stop; Enter or a
// double-click edits the region's label in place. A region moves by dragging
// it, or in a keyboard move mode (M, or the Move button): both ask core, as a
// dry run, whether a place is allowed before showing it so, and move it with
// one history edit. Where a drop can land is screens/canvas.ts's. The palette
// builds on this (children).

import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import type { Files, Region, RegionBox, Screen } from "@c65llc/starboard-core";

import { getCore } from "../core.ts";
import { pathAfterMove, refusalText, slotAt, slots } from "../screens/canvas.ts";
import type { Slot } from "../screens/canvas.ts";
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
  | { key: string; files: Files; src: string; alt: string; width: number; height: number; root: RegionBox; boxes: RegionBox[] }
  | { key: string; error: string };

/** percent is v/of as a CSS percentage. */
const percent = (v: number, of: number) => `${(v / of) * 100}%`;

/** Whether core allows a move to a slot: asked once per place in a move. */
type Verdict = { state: "pending" } | { state: "ok" } | { state: "refused"; message: string };

/** A move in progress, by pointer or keyboard: the slots it can go to and the one chosen (-1: none). */
interface Move {
  mode: "drag" | "key";
  path: string;
  slots: Slot[];
  hover: number;
}

/** How far a pointer travels before a press on a region is a drag. */
const DRAG_PX = 4;

const slotKey = (s: Slot) => `${s.into}|${s.index}`;

export function Canvas({ files, screen, formFactor, root, layout, selected, onSelect, children }: Props) {
  const key = `${screen.id}\u0000${formFactor}`;
  const title = screen.title || screen.id;
  const alt = `Wireframe of ${screen.id} on ${formFactor}`;
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [focused, setFocused] = useState<string | undefined>(undefined);
  const [editing, setEditing] = useState<string | undefined>(undefined);
  const layer = useRef<HTMLDivElement>(null);
  const [move, setMove] = useState<Move | null>(null);
  // What a move ended in, said while the selection it is about is the one selected.
  const [note, setNote] = useState<{ text: string; at: string | undefined } | null>(null);
  const [, setVerdicts] = useState(0);
  // The move as the window's pointer handlers see it, which outlive a render.
  const moving = useRef<Move | null>(null);
  // Core's answers for this move, by place; a new one starts each move and when the files change.
  const answers = useRef({ done: new Map<string, Verdict>(), asked: new Map<string, Promise<Verdict>>() });
  // Core is asked one place at a time: the place wanted next waits, and a newer one replaces it.
  const queue = useRef<{ busy: boolean; next: { cache: typeof answers.current; key: string; path: string; slot: Slot; settle(v: Verdict): void } | null }>({ busy: false, next: null });
  const drag = useRef<{ path: string; x: number; y: number; id: number; el: HTMLElement; started: boolean; cancelled: boolean; off(): void } | null>(null);
  const suppressClick = useRef(false);
  // The path to focus once its option is drawn: a moved region, at its new place.
  const refocus = useRef<string | undefined>(undefined);

  useEffect(() => {
    let live = true;
    getCore()
      .renderLayout(files, screen.id, formFactor)
      .then((r) => live && setDrawn({ key, files, src: dataUrl(r.svg), alt, width: r.width, height: r.height, root: r.root, boxes: r.regions }))
      .catch((err: unknown) => live && setDrawn({ key, error: err instanceof Error ? err.message : String(err) }));
    return () => {
      live = false;
    };
  }, [files, screen.id, formFactor, key, alt]);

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
  const stale = other || ("files" in drawn && drawn.files !== files);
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

  // A label edit does not outlive its region, nor the screen it was on.
  useEffect(() => {
    if (editing !== undefined && !byPath.has(editing)) setEditing(undefined);
  }, [editing, byPath]);
  useEffect(() => {
    setEditing(undefined);
    setFocused(undefined);
  }, [key]);

  const put = (m: Move | null) => {
    moving.current = m;
    setMove(m);
  };
  const fresh = () => {
    queue.current.next = null;
    answers.current = { done: new Map(), asked: new Map() };
    setVerdicts((n) => n + 1);
  };
  /** endMove leaves the move, and says how it ended. */
  const endMove = (said: string, at: string | undefined = ctx.current.selected) => {
    put(null);
    setNote({ text: said, at });
  };
  // What the move was about is gone with the files it was asked of, and with the screen.
  useEffect(() => {
    fresh();
    if (moving.current) endMove("Not moved");
  }, [files, key]);

  // A moved region takes focus at its new place once it is drawn.
  useEffect(() => {
    const path = refocus.current;
    if (path !== undefined && has(path) && !stale) {
      refocus.current = undefined;
      setFocused(path);
      focusOption(path);
    }
  });

  const moveOp = (path: string, slot: Slot) => ({
    op: "moveRegionTo" as const,
    screen: screen.id,
    path,
    to: slot.into,
    index: slot.index,
  });

  /** pump asks core about the place wanted next, when it is not busy with another. */
  const pump = () => {
    const q = queue.current;
    const want = q.next;
    if (q.busy || !want) return;
    q.next = null;
    q.busy = true;
    getCore()
      .edit(ctx.current.files, [moveOp(want.path, want.slot)])
      .then(
        (): Verdict => ({ state: "ok" }),
        (err: unknown): Verdict => ({ state: "refused", message: refusalText(err instanceof Error ? err.message : String(err)) }),
      )
      .then((v) => {
        q.busy = false;
        if (answers.current === want.cache) {
          want.cache.done.set(want.key, v);
          setVerdicts((n) => n + 1);
        }
        want.settle(v);
        pump();
      });
  };

  /**
   * check asks core, without saving, whether path may go to slot; each place
   * is asked once a move. At most one ask is out at a time, and of those
   * waiting only the latest is kept (a place passed over is forgotten, and
   * asked again if it is wanted), so a drop waits on at most one other.
   */
  const check = (path: string, slot: Slot): Promise<Verdict> => {
    const cache = answers.current;
    const key = slotKey(slot);
    const had = cache.asked.get(key);
    if (had) return had;
    const skipped = queue.current.next;
    if (skipped && skipped.cache === cache) {
      cache.asked.delete(skipped.key);
      cache.done.delete(skipped.key);
    }
    cache.done.set(key, { state: "pending" });
    setVerdicts((n) => n + 1);
    const asked = new Promise<Verdict>((settle) => {
      queue.current.next = { cache, key, path, slot, settle };
    });
    cache.asked.set(key, asked);
    pump();
    return asked;
  };

  /** choose points a move at one of its slots, and asks core about it. */
  const choose = (m: Move, hover: number) => {
    put({ ...m, hover });
    const slot = m.slots[hover];
    if (slot) void check(m.path, slot);
  };

  /** drop moves path to slot if core allows it, and otherwise leaves everything as it is. */
  const drop = async (path: string, slot: Slot) => {
    const files0 = ctx.current.files;
    const verdict = await check(path, slot);
    if (verdict.state !== "ok" || ctx.current.files !== files0) {
      endMove("Not moved");
      return;
    }
    const c = ctx.current;
    const after = pathAfterMove(path, slot.into, slot.index, c.root);
    endMove(`Moved ${c.byPath.get(path) ? regionName(c.byPath.get(path) as Region) : "the region"}`, after);
    // As the tree's moves do: select the new path first, and take it back if nothing was saved.
    const before = { screen: c.screen.id, region: path };
    onSelect(after);
    const outcome = await edit([moveOp(path, slot)], { before, after: { screen: c.screen.id, region: after } });
    if (outcome === "saved" || outcome === "pending") refocus.current = after;
    else onSelect(path);
  };

  const enterMove = (path: string | undefined) => {
    const c = ctx.current;
    if (path === undefined || c.stale || c.editing !== undefined || !c.movable.has(path) || !c.drawn || !("boxes" in c.drawn)) return;
    fresh();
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
      if (slot) void drop(m.path, slot);
    } else if (e.key === "Tab") return;
    e.preventDefault();
  };

  const onPointerDown = (e: PointerEvent, path: string) => {
    suppressClick.current = false;
    const c = ctx.current;
    if (e.button !== 0 || !e.isPrimary || c.stale || c.editing !== undefined || moving.current || drag.current || !c.movable.has(path)) return;
    const d = { path, x: e.clientX, y: e.clientY, id: e.pointerId, el: e.currentTarget as HTMLElement, started: false, cancelled: false, off: () => {} };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== d.id || d.cancelled) return;
      const now = ctx.current;
      if (!d.started) {
        if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) <= DRAG_PX || now.stale || !now.drawn || !("boxes" in now.drawn)) return;
        d.started = true;
        suppressClick.current = true;
        try {
          d.el.setPointerCapture(d.id);
        } catch {
          // The pointer is gone: the window's own events still end the drag.
        }
        fresh();
        setNote(null);
        onSelect(path);
        put({ mode: "drag", path, slots: slots({ root: now.drawn.root, regions: now.drawn.boxes }, now.layout, now.root, path), hover: -1 });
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
      if (m && slot && ev.type === "pointerup") void drop(m.path, slot);
      else endMove("Not moved");
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !d.started || d.cancelled) return;
      ev.preventDefault();
      ev.stopPropagation();
      d.cancelled = true;
      endMove("Not moved");
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    window.addEventListener("keydown", onKey, true);
    d.off = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      window.removeEventListener("keydown", onKey, true);
    };
    drag.current = d;
  };
  // Leaving the canvas ends a drag begun on it.
  useEffect(() => () => drag.current?.off(), []);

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
    setFocused(path);
    onSelect(path);
    setNote(null);
    setEditing(path);
  };

  /** finish ends the label edit, committing text unless it is null, and puts focus back on the option. */
  const finish = (path: string, text: string | null, refocus: boolean) => {
    setEditing(undefined);
    if (refocus) {
      setFocused(path);
      focusOption(path);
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
  const verdictOf = (s: Slot | undefined) => (s ? answers.current.done.get(slotKey(s)) : undefined);
  const hovered = move?.slots[move.hover];
  const hoveredVerdict = verdictOf(hovered);
  const refusal = hoveredVerdict?.state === "refused" ? hoveredVerdict.message : "";
  const moved = move ? byPath.get(move.path) : undefined;
  // What a screen reader is told as the mode changes.
  const said = move
    ? move.mode === "drag"
      ? refusal
        ? `Can't move here: ${refusal}`
        : `Moving ${moved ? regionName(moved) : "the region"}`
      : hovered
        ? `${hovered.label}${refusal ? ` — can't move here: ${refusal}` : ""}`
        : `Moving ${moved ? regionName(moved) : "the region"}. Arrow keys choose a place, Enter moves it here, Escape cancels.`
    : note && note.at === selected
      ? note.text
      : editingRegion
        ? `Editing the label of ${regionName(editingRegion)}`
        : selectedRegion
          ? `Selected ${regionName(selectedRegion)}`
          : "";
  const canMove = !stale && !move && editing === undefined && selected !== undefined && has(selected) && movable.has(selected);

  return (
    <figure class={move ? "canvas canvas--moving" : "canvas"} data-root={root}>
      {drawn && "src" in drawn ? (
        <div class="canvas__stage" inert={other} aria-busy={stale ? "true" : undefined}>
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
      <button type="button" class="button button--small canvas__move" disabled={!canMove} onClick={() => enterMove(selected)}>
        Move
      </button>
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
      onBlur={(e) => finish(e.currentTarget.value, false)}
    />
  );
}
