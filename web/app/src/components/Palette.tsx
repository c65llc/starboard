// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The palette of region kinds above the canvas: a toolbar of buttons, one per
// kind in the registry. Activating one (click, Enter, Space) adds a region of
// that kind where "+ Region" does; pressing and dragging one onto the canvas
// hands the drag to the canvas, which says where it may land. It is one Tab
// stop, with Left and Right (and Home and End) between the buttons.

import { useRef, useState } from "preact/hooks";

interface Props {
  kinds: string[];
  onInsert(kind: string): void;
  onDragStart(kind: string, e: PointerEvent): void;
}

/** How far a press travels before it was a drag and not a click (as the canvas's). */
const DRAG_PX = 4;

export function Palette({ kinds, onInsert, onDragStart }: Props) {
  const [at, setAt] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  // A press that ever travelled past the threshold was a drag, wherever it was released (back at the press
  // point, or after Escape): the click that ends it adds nothing. The latch lives for that click only.
  const dragged = useRef(false);
  // Whether a press is in progress: a key during one (Escape cancelling the drag) must not clear the latch.
  const pressed = useRef(false);
  const current = Math.min(at, kinds.length - 1);

  const go = (to: number) => {
    const next = (to + kinds.length) % kinds.length;
    setAt(next);
    bar.current?.querySelectorAll<HTMLElement>("button")[next]?.focus();
  };

  return (
    <div
      class="palette"
      role="toolbar"
      aria-label="Add a region"
      ref={bar}
      onKeyDown={(e) => {
        // No click is coming from a press that is over: a key now is a new activation, never the drag's click.
        if (!pressed.current) dragged.current = false;
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === "ArrowRight") go(current + 1);
        else if (e.key === "ArrowLeft") go(current - 1);
        else if (e.key === "Home") go(0);
        else if (e.key === "End") go(kinds.length - 1);
        else return;
        e.preventDefault();
      }}
    >
      {kinds.map((kind, i) => (
        <button
          key={kind}
          type="button"
          class="button button--small palette__kind"
          tabIndex={i === current ? 0 : -1}
          onFocus={() => setAt(i)}
          onPointerDown={(e) => {
            dragged.current = false;
            pressed.current = false;
            if (e.button !== 0) return;
            pressed.current = true;
            const x = e.clientX;
            const y = e.clientY;
            const move = (ev: PointerEvent) => {
              if (!ev.isPrimary) return;
              if (Math.hypot(ev.clientX - x, ev.clientY - y) > DRAG_PX) dragged.current = true;
            };
            const end = (ev: PointerEvent) => {
              if (!ev.isPrimary) return;
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", end);
              window.removeEventListener("pointercancel", end);
              pressed.current = false;
              // A cancelled press ends in no click, so nothing is left to swallow.
              if (ev.type === "pointercancel") dragged.current = false;
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", end);
            window.addEventListener("pointercancel", end);
            onDragStart(kind, e);
          }}
          onClick={() => {
            if (dragged.current) {
              dragged.current = false;
              return;
            }
            onInsert(kind);
          }}
        >
          {kind}
        </button>
      ))}
    </div>
  );
}
