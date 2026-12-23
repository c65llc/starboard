// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The flow canvas: a card for each place the flow visits, a row on it for
// each move that leaves it, and a line from the row to where it goes. The
// cards arrange themselves (flows/layout.ts); what a drag changes is the
// flow, never a position:
//
// - a dot dragged to a card, or to blank canvas, makes a move or leads one
//   elsewhere;
// - a card, or a screen from the list, dropped on a line goes between its
//   two ends;
// - a card dragged past its neighbour changes their order;
// - a screen from the list dropped on a card is somewhere that card leads.
//
// Everything a drag does has a button or a key as well: a row is a button,
// "Add a move" opens the same list a dropped line does, and the inspector
// has the rest. The zoom is the app map's (map/zoom.ts): the drawing is
// scaled inside a box that scrolls.

import type { RefObject, TargetedPointerEvent } from "preact";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { FlowPath, FlowPlace, FlowStop, Screen } from "@c65llc/starboard-core";

import { CARD_WIDTH, columnOrder, dotTop, layoutFlow, linePath, startOf } from "../flows/layout.ts";
import type { FlowLayout, PlacedLine } from "../flows/layout.ts";
import { addMove, addPlace, canInsert, insertPlace, isUnknown, linkOffers, linkRegion, newMoment, orderPlaces, placeAt, regionTitle, removeMove, removePlace, screenStop, setMove, shiftMove, stopKey, titleOf } from "../flows/path.ts";
import type { FlowSelection } from "../flows/path.ts";
import { clampZoom, fitZoom, revealScroll, stepZoom, wheelZoom, zoomAround } from "../map/zoom.ts";
import { FlowPicker } from "./FlowPicker.tsx";
import type { PickerItem, PickerRequest } from "./FlowPicker.tsx";

/** What the list of screens asks of the canvas. */
export interface FlowCanvasPort {
  /** Begins dragging a screen in from outside. */
  begin(e: PointerEvent, screen: string): void;
}

interface Props {
  path: FlowPath;
  /** The screen the flow starts on. */
  entry: string;
  screens: ReadonlyMap<string, Screen>;
  selection: FlowSelection | null;
  select(selection: FlowSelection | null): void;
  change(path: FlowPath): void;
  thumb(screen: string): string | undefined;
  port: RefObject<FlowCanvasPort | null>;
}

/** How far a pointer travels before a press is a drag. */
const DRAG_PX = 5;
/** How near the box's edge a drag scrolls it, and by how much a move. */
const EDGE_PX = 28;
const EDGE_SCROLL = 14;
/** Fit never draws a flow so small that its titles cannot be read or its rows (32 px) are under the 24 px a target needs. */
const FIT_FLOOR = 0.8;
/** The room between the drawing and the box, left out of what a flow is fitted to. */
const FIT_MARGIN = 16;

type Drag =
  | { kind: "card"; key: string; dx: number; dy: number }
  | { kind: "line"; key: string; move: number | null; x: number; y: number }
  | { kind: "screen"; screen: string; x: number; y: number };

/** What is under the pointer: a card, a line, blank canvas, or nothing of the canvas's. */
type Under = { on: "card"; key: string } | { on: "line"; line: PlacedLine } | { on: "canvas" } | { on: "nothing" };

const sameLine = (a: PlacedLine, b: PlacedLine) => a.key === b.key && a.move === b.move;

interface CardProps {
  place: FlowPlace;
  isStart: boolean;
  screens: ReadonlyMap<string, Screen>;
  thumb(screen: string): string | undefined;
  selection: FlowSelection | null;
  isTarget: boolean;
  isMoving: boolean;
  position: { left: string; top: string };
  on: {
    down(e: TargetedPointerEvent<HTMLElement>, key: string): void;
    dot(e: TargetedPointerEvent<HTMLElement>, key: string, move: number | null): void;
    select(selection: FlowSelection): void;
    add(key: string, at: DOMRect): void;
    keys(e: KeyboardEvent, selection: FlowSelection): void;
  };
}

function Card({ place, isStart, screens, thumb, selection, isTarget, isMoving, position, on }: CardProps) {
  const key = stopKey(place);
  const title = titleOf(place, screens);
  const unknown = isUnknown(place, screens);
  const isSelected = selection?.key === key;
  const src = place.screen ? thumb(place.screen) : undefined;
  const classes = ["flow-card", place.moment ? "flow-card--moment" : "", unknown ? "flow-card--unknown" : "", isSelected && selection.move === undefined ? "flow-card--selected" : "", isTarget ? "flow-card--target" : "", isMoving ? "flow-card--moving" : ""];
  return (
    <div class={classes.filter(Boolean).join(" ")} role="group" aria-label={title} data-place={key} style={position} onPointerDown={(e) => on.down(e, key)}>
      <button
        type="button"
        class="flow-card__head"
        aria-pressed={isSelected && selection.move === undefined}
        onClick={() => on.select({ key })}
        onKeyDown={(e) => on.keys(e, { key })}
      >
        {place.screen ? <span class="flow-card__thumb">{src ? <img src={src} alt="" draggable={false} /> : null}</span> : null}
        <span class="flow-card__names">
          <span class="flow-card__title">{title}</span>
          {place.screen ? <code class="flow-card__ref">{key}</code> : null}
          {unknown ? <span class="flow-card__unknown">Not in this project</span> : null}
        </span>
        {isStart ? <span class="flow-card__start">Start</span> : null}
      </button>
      {place.moves.map((move, at) => {
        const isOn = isSelected && selection.move === at;
        const to = titleOf(move.to, screens);
        const by = move.region && regionTitle(place, move.region, screens);
        return (
          <div key={at} class={`flow-card__row${isOn ? " flow-card__row--selected" : ""}`}>
            <button
              type="button"
              class="flow-card__move"
              aria-pressed={isOn}
              aria-label={`${[by || (move.when ? "" : "Then"), move.when ? `when ${move.when}` : ""].filter(Boolean).join(" ")}, goes to ${to}`}
              onClick={() => on.select({ key, move: at })}
              onKeyDown={(e) => on.keys(e, { key, move: at })}
            >
              <span>{by || (move.when ? "" : "Then")}</span>
              {move.when ? <small>when {move.when}</small> : null}
            </button>
            <span class="flow-card__dot" aria-hidden="true" title="Drag to where this goes" onPointerDown={(e) => on.dot(e, key, at)} />
          </div>
        );
      })}
      <div class="flow-card__row flow-card__row--add">
        <button type="button" class="flow-card__move" aria-label={`Add a move from ${title}`} aria-haspopup="dialog" onClick={(e) => on.add(key, e.currentTarget.getBoundingClientRect())}>
          Add a move
        </button>
        <span class="flow-card__dot flow-card__dot--add" aria-hidden="true" title="Drag to another screen" onPointerDown={(e) => on.dot(e, key, null)} />
      </div>
    </div>
  );
}

export function FlowCanvas({ path, entry, screens, selection, select, change, thumb, port }: Props) {
  const start = startOf(path, entry);
  const box = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<FlowLayout | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  // Until the reader zooms, the canvas keeps the whole flow in view.
  const [isFitted, setFitted] = useState(true);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [under, setUnder] = useState<Under>({ on: "nothing" });
  const [picker, setPicker] = useState<PickerRequest | null>(null);
  const [said, setSaid] = useState("");

  // The handlers a drag leaves on the window outlive the render that made them.
  const latest = useRef({ path, screens, layout, zoom, selection });
  latest.current = { path, screens, layout, zoom, selection };

  // Only the newest layout is shown: an earlier one can finish later.
  useEffect(() => {
    let isLive = true;
    import("../map/engine.ts")
      .then((m) => layoutFlow(path, entry, m.workerElk()))
      .then((next) => {
        if (!isLive) return;
        setLayout(next);
        setFailed(null);
      })
      .catch((err: unknown) => isLive && setFailed(err instanceof Error ? err.message : String(err)));
    return () => {
      isLive = false;
    };
  }, [path, entry]);

  const fit = useCallback(() => {
    const el = box.current;
    const drawn = latest.current.layout;
    if (!el || !drawn || el.clientWidth === 0) return;
    setZoom(fitZoom({ width: el.clientWidth - FIT_MARGIN, height: el.clientHeight - FIT_MARGIN }, drawn, FIT_FLOOR));
  }, []);
  useLayoutEffect(() => {
    if (isFitted) fit();
  }, [layout, isFitted, fit]);
  useEffect(() => {
    const el = box.current;
    if (!el || !isFitted || typeof ResizeObserver !== "function") return;
    const seen = new ResizeObserver(() => fit());
    seen.observe(el);
    return () => seen.disconnect();
  }, [isFitted, fit]);

  /** zoomTo changes the zoom, keeping the drawing still under point (the middle of the box, by default). */
  const anchor = useRef<{ x: number; y: number; from: number } | null>(null);
  const zoomTo = useCallback((next: number, point?: { x: number; y: number }) => {
    const el = box.current;
    const from = latest.current.zoom;
    if (!el || next === from) return;
    anchor.current = { ...(point ?? { x: el.clientWidth / 2, y: el.clientHeight / 2 }), from };
    setFitted(false);
    setZoom(clampZoom(next));
  }, []);
  useLayoutEffect(() => {
    const el = box.current;
    const a = anchor.current;
    anchor.current = null;
    if (!el || !a) return;
    const to = zoomAround({ left: el.scrollLeft, top: el.scrollTop }, a, a.from, zoom);
    el.scrollLeft = to.left;
    el.scrollTop = to.top;
  }, [zoom]);
  // Not passive, so that a pinch zooms the canvas and not the page.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomTo(wheelZoom(latest.current.zoom, e.deltaY, e.deltaMode), { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomTo]);

  // What is selected is brought into view, as when it was chosen from a step or just added.
  const selected = selection?.key;
  useEffect(() => {
    const el = box.current;
    const card = selected === undefined ? undefined : layout?.cards.get(selected);
    if (!el || !card || drag) return;
    const to = revealScroll({ left: el.scrollLeft, top: el.scrollTop }, { width: el.clientWidth, height: el.clientHeight }, card, zoom, FIT_MARGIN);
    el.scrollLeft = to.left;
    el.scrollTop = to.top;
  }, [selected, layout]);

  /** make saves next, selects what it is about, and says what was done. */
  const make = (next: FlowPath, on: FlowSelection | null, what: string) => {
    if (next === latest.current.path) return;
    change(next);
    select(on);
    setSaid(what);
  };
  const nameOf = (stop: FlowStop) => titleOf(stop, latest.current.screens);
  const stopAt = (key: string): FlowStop | undefined => placeAt(latest.current.path, key);

  /** connect leads the move at move, or a new one, from key to stop. */
  const connect = (key: string, move: number | null, stop: FlowStop, region?: string) => {
    const now = latest.current.path;
    const from = placeAt(now, key);
    if (!from) return;
    if (move === null) {
      make(addMove(now, key, stop, region ?? linkRegion(latest.current.screens, from, stop)), { key, move: from.moves.length }, `Added a move from ${nameOf(from)} to ${nameOf(stop)}.`);
    } else make(setMove(now, { key, move }, { to: stop }), { key, move }, `The move now goes to ${nameOf(stop)}.`);
  };
  /** whereTo is the list of places a move can go: words of its own, then every screen. */
  const whereTo = (use: (stop: FlowStop) => void): PickerItem[] => [
    { label: "Something that is not a screen", detail: "", run: () => use(newMoment(latest.current.path)) },
    ...[...latest.current.screens.values()].map((s) => ({ label: s.title || s.id, detail: s.id, run: () => use(screenStop(s.id)) })),
  ];
  const openAdd = (key: string, at: DOMRect) => {
    const place = placeAt(latest.current.path, key);
    if (!place) return;
    const offers = linkOffers(place, latest.current.screens).map((o) => ({ label: `${regionTitle(place, o.region, latest.current.screens)} to ${nameOf(screenStop(o.to))}`, detail: "a link this screen has", run: () => connect(key, null, screenStop(o.to), o.region) }));
    setPicker({ x: at.right + 12, y: at.top, title: `From ${nameOf(place)}`, items: [...offers, ...whereTo((stop) => connect(key, null, stop))] });
  };

  /** place adds a screen from the list where it was dropped. */
  const dropScreen = (screen: string, at: Under) => {
    const { path: now, screens: known } = latest.current;
    const stop = screenStop(screen);
    const key = stopKey(stop);
    if (at.on === "card" && at.key !== key) return connect(at.key, null, stop);
    if (at.on === "line" && canInsert(now, at.line, stop)) return make(insertPlace(now, at.line, stop, known), { key }, `Put ${nameOf(stop)} between ${nameOf(stopAt(at.line.key) ?? stop)} and ${nameOf(stopAt(at.line.to) ?? stop)}.`);
    if (at.on === "nothing") return;
    if (placeAt(now, key)) {
      select({ key });
      setSaid(`${nameOf(stop)} is in the flow already.`);
    } else make(addPlace(now, stop), { key }, `Added ${nameOf(stop)}.`);
  };
  /** dropCard ends the drag of a card, dy down the drawing from where it was. */
  const dropCard = (key: string, dy: number, at: Under) => {
    const { path: now, layout: drawn, screens: known } = latest.current;
    const stop = placeAt(now, key);
    if (!stop || !drawn) return;
    if (at.on === "line" && canInsert(now, at.line, stop)) return make(insertPlace(now, at.line, stop, known), { key }, `Put ${nameOf(stop)} between ${nameOf(stopAt(at.line.key) ?? stop)} and ${nameOf(stopAt(at.line.to) ?? stop)}.`);
    const next = orderPlaces(now, columnOrder(drawn, key, (drawn.cards.get(key)?.y ?? 0) + dy));
    if (JSON.stringify(next) !== JSON.stringify(now)) make(next, { key }, `Moved ${nameOf(stop)}.`);
  };

  /** underPointer reads what is drawn at a point of the window. The card being dragged lets the pointer through. */
  const underPointer = (x: number, y: number): Under => {
    const hits = document.elementsFromPoint(x, y);
    if (!hits.some((el) => el === box.current)) return { on: "nothing" };
    const key = hits.map((el) => el.closest<HTMLElement>("[data-place]")?.dataset["place"]).find((k) => k !== undefined);
    if (key !== undefined) return { on: "card", key };
    const n = hits.map((el) => (el instanceof SVGElement ? el.dataset["line"] : undefined)).find((v) => v !== undefined);
    const line = n === undefined ? undefined : latest.current.layout?.lines[Number(n)];
    return line ? { on: "line", line } : { on: "canvas" };
  };
  /** inDrawing is a point of the window in the drawing's own coordinates. */
  const inDrawing = (x: number, y: number) => {
    const r = world.current?.getBoundingClientRect();
    return { x: (x - (r?.left ?? 0)) / latest.current.zoom, y: (y - (r?.top ?? 0)) / latest.current.zoom };
  };

  /** track follows a press until it is let go: at each move of a drag, and once at its end. */
  const track = (e: PointerEvent, during: (ev: PointerEvent) => void, end: (ev: PointerEvent | null, isDrag: boolean) => void) => {
    const start = { x: e.clientX, y: e.clientY };
    const pointer = e.pointerId;
    let isDrag = false;
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      if (!isDrag && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_PX) return;
      isDrag = true;
      const el = box.current;
      const r = el?.getBoundingClientRect();
      if (el && r) {
        const by = (at: number, from: number, to: number) => (at < from || at > to ? 0 : at < from + EDGE_PX ? -EDGE_SCROLL : at > to - EDGE_PX ? EDGE_SCROLL : 0);
        el.scrollLeft += by(ev.clientX, r.left, r.right);
        el.scrollTop += by(ev.clientY, r.top, r.bottom);
      }
      during(ev);
      setUnder(underPointer(ev.clientX, ev.clientY));
    };
    const stop = (ev: PointerEvent | null) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
      // The click that ends a drag is the drag's: it selects nothing.
      if (isDrag) window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, true), 0);
      setUnder({ on: "nothing" });
      end(ev, isDrag);
      setDrag(null);
    };
    const swallow = (ev: Event) => ev.stopPropagation();
    const onUp = (ev: PointerEvent) => ev.pointerId === pointer && stop(ev);
    const onCancel = (ev: PointerEvent) => ev.pointerId === pointer && stop(null);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !isDrag) return;
      ev.preventDefault();
      ev.stopPropagation();
      stop(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
  };

  const cardDown = (e: TargetedPointerEvent<HTMLElement>, key: string) => {
    if (e.button !== 0 || !e.isPrimary) return;
    // The canvas would take the press as one on blank canvas.
    e.stopPropagation();
    const start = inDrawing(e.clientX, e.clientY);
    const by = (ev: PointerEvent) => {
      const p = inDrawing(ev.clientX, ev.clientY);
      return { dx: p.x - start.x, dy: p.y - start.y };
    };
    track(
      e,
      (ev) => setDrag({ kind: "card", key, ...by(ev) }),
      (ev, isDrag) => {
        if (ev && isDrag) dropCard(key, by(ev).dy, underPointer(ev.clientX, ev.clientY));
      },
    );
  };
  const dotDown = (e: TargetedPointerEvent<HTMLElement>, key: string, move: number | null) => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.stopPropagation();
    e.preventDefault();
    const dot = e.currentTarget.getBoundingClientRect();
    track(
      e,
      (ev) => setDrag({ kind: "line", key, move, ...inDrawing(ev.clientX, ev.clientY) }),
      (ev, isDrag) => {
        if (!ev) return;
        if (!isDrag) return move === null ? openAdd(key, dot) : select({ key, move });
        const at = underPointer(ev.clientX, ev.clientY);
        if (at.on === "nothing") return;
        const stop = at.on === "card" ? stopAt(at.key) : undefined;
        if (stop) connect(key, move, stop);
        else setPicker({ x: ev.clientX, y: ev.clientY, title: "Go to", items: whereTo((to) => connect(key, move, to)) });
      },
    );
  };
  useEffect(() => {
    port.current = {
      begin: (e, screen) =>
        track(
          e,
          (ev) => setDrag({ kind: "screen", screen, x: ev.clientX, y: ev.clientY }),
          (ev, isDrag) => {
            if (ev && isDrag) dropScreen(screen, underPointer(ev.clientX, ev.clientY));
          },
        ),
    };
    return () => {
      port.current = null;
    };
  });
  /** A press on blank canvas clears the selection, and drags the canvas (by touch, the box scrolls by itself). */
  const canvasDown = (e: TargetedPointerEvent<HTMLElement>) => {
    const el = box.current;
    if (e.button !== 0 || !e.isPrimary || !el) return;
    const from = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    select(null);
    if (e.pointerType === "touch") return;
    const onMove = (ev: PointerEvent) => {
      el.scrollLeft = from.left + from.x - ev.clientX;
      el.scrollTop = from.top + from.y - ev.clientY;
    };
    const end = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const keys = (e: KeyboardEvent, on: FlowSelection) => {
    const now = latest.current.path;
    const { move } = on;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      const name = nameOf(stopAt(on.key) ?? screenStop(""));
      if (move === undefined) make(removePlace(now, on.key), null, `Removed ${name}.`);
      else make(removeMove(now, { key: on.key, move }), { key: on.key }, `Removed a move from ${name}.`);
      box.current?.focus({ preventScroll: true });
    } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const by = e.key === "ArrowUp" ? -1 : 1;
      if (move !== undefined) return make(shiftMove(now, { key: on.key, move }, by), { key: on.key, move: move + by }, "Moved it.");
      const drawn = latest.current.layout;
      const own = drawn?.cards.get(on.key);
      if (!drawn || !own) return;
      const order = columnOrder(drawn, on.key, own.y);
      const beside = drawn.cards.get(order[order.indexOf(on.key) + by] ?? "");
      if (beside) dropCard(on.key, beside.y + by - own.y, { on: "canvas" });
    } else if (e.key === "Escape") select(null);
  };

  // A layout still being made shows the one before: its own path, so a row and its line always match.
  const drawn = layout?.path;
  const target = under.on === "card" && drag && !(drag.kind === "card" || (drag.kind === "line" && drag.key === under.key && drag.move === null)) ? under.key : undefined;
  const inserting = drag?.kind === "card" ? placeAt(path, drag.key) : drag?.kind === "screen" ? screenStop(drag.screen) : undefined;
  const lineTarget = under.on === "line" && inserting && canInsert(path, under.line, inserting) ? under.line : undefined;
  const live = drag?.kind === "line" ? layout?.cards.get(drag.key) : undefined;
  const livePlace = drag?.kind === "line" && drawn ? placeAt(drawn, drag.key) : undefined;

  return (
    <div class="flow-canvas">
      <div ref={box} class="flow-canvas__box" role="group" aria-label="Flow canvas" tabIndex={-1} onPointerDown={canvasDown}>
        {layout ? (
          <div class="flow-canvas__sizer" style={{ width: `${layout.width * zoom}px`, height: `${layout.height * zoom}px` }}>
            <div ref={world} class="flow-canvas__world" style={{ width: `${layout.width}px`, height: `${layout.height}px`, transform: `scale(${zoom})` }}>
              <svg class="flow-canvas__lines" width={layout.width} height={layout.height} aria-hidden="true">
                <defs>
                  {["idle", "on"].map((name) => (
                    <marker key={name} id={`flow-arrow-${name}`} class={`flow-arrow flow-arrow--${name}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto">
                      <path d="M0 0L10 5L0 10z" />
                    </marker>
                  ))}
                </defs>
                {layout.lines.map((line, i) => {
                  const isOn = (selection?.key === line.key && selection.move === line.move) || (lineTarget !== undefined && sameLine(line, lineTarget));
                  const isMoved = drag?.kind === "line" && drag.key === line.key && drag.move === line.move;
                  const d = linePath(line.points);
                  return (
                    <g key={`${line.key} ${line.move}`} class={isMoved ? "flow-line flow-line--moved" : "flow-line"}>
                      <path class={`flow-line__stroke${isOn ? " flow-line__stroke--on" : ""}`} d={d} marker-end={`url(#flow-arrow-${isOn ? "on" : "idle"})`} />
                      <path
                        class="flow-line__hit"
                        data-line={i}
                        d={d}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          select({ key: line.key, move: line.move });
                        }}
                      />
                    </g>
                  );
                })}
                {live && livePlace && drag?.kind === "line"
                  ? (() => {
                      const from = { x: live.x + CARD_WIDTH, y: live.y + dotTop(livePlace, drag.move ?? livePlace.moves.length) };
                      return <path class="flow-line__live" d={`M${from.x} ${from.y}C${from.x + 60} ${from.y} ${drag.x - 60} ${drag.y} ${drag.x} ${drag.y}`} />;
                    })()
                  : null}
              </svg>
              {drawn?.places.map((place) => {
                const key = stopKey(place);
                const at = layout.cards.get(key);
                if (!at) return null;
                const isMoving = drag?.kind === "card" && drag.key === key;
                const by = isMoving ? drag : { dx: 0, dy: 0 };
                return (
                  <Card
                    key={key}
                    place={place}
                    isStart={key === start}
                    screens={screens}
                    thumb={thumb}
                    selection={selection}
                    isTarget={target === key}
                    isMoving={isMoving}
                    position={{ left: `${at.x + by.dx}px`, top: `${at.y + by.dy}px` }}
                    on={{ down: cardDown, dot: dotDown, select, add: openAdd, keys }}
                  />
                );
              })}
            </div>
          </div>
        ) : null}
        {path.places.length === 0 ? <p class="flow-canvas__empty">Drag a screen here from the list, or press one there, to start the flow.</p> : null}
        {failed ? (
          <p class="flow-canvas__empty" role="alert">
            Starboard could not arrange the flow ({failed}). The flow is safe: edit it under Source, and reload to try the canvas again.
          </p>
        ) : null}
      </div>
      <div class="flow-canvas__foot">
        {path.places.length > 0 ? <p class="flow-canvas__tip">Drag a dot to connect, or a card onto a line to put it there.</p> : null}
        <div class="flow-canvas__zoom" role="group" aria-label="Zoom">
          <button type="button" class="button button--small" aria-label="Zoom out" onClick={() => zoomTo(stepZoom(zoom, -1))}>
            −
          </button>
          <span class="flow-canvas__level">{Math.round(zoom * 100)}%</span>
          <button type="button" class="button button--small" aria-label="Zoom in" onClick={() => zoomTo(stepZoom(zoom, 1))}>
            +
          </button>
          <button
            type="button"
            class="button button--small"
            onClick={() => {
              setFitted(true);
              fit();
            }}
          >
            Fit
          </button>
        </div>
      </div>
      <span class="visually-hidden" role="status">
        {said}
      </span>
      {drag?.kind === "screen" ? (
        <div class="flow-ghost" aria-hidden="true" style={{ left: `${drag.x + 10}px`, top: `${drag.y + 10}px` }}>
          {titleOf(screenStop(drag.screen), screens)}
        </div>
      ) : null}
      {picker ? <FlowPicker request={picker} close={() => setPicker(null)} /> : null}
    </div>
  );
}
