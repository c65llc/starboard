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
  // A press that was dragged ends in a click on the button (it holds the pointer): that click adds nothing.
  const dragged = useRef(false);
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
            if (e.button !== 0) return;
            const x = e.clientX;
            const y = e.clientY;
            const up = (ev: PointerEvent) => {
              if (!ev.isPrimary) return;
              window.removeEventListener("pointerup", up);
              window.removeEventListener("pointercancel", up);
              dragged.current = Math.hypot(ev.clientX - x, ev.clientY - y) > DRAG_PX;
            };
            window.addEventListener("pointerup", up);
            window.addEventListener("pointercancel", up);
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
