// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The small list the canvas opens where a line was dropped, or beside "Add a
// move": what to go to, narrowed by typing. Escape, or a press outside it,
// closes it, and the focus goes back to where it was.

import { useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks";

export interface PickerItem {
  label: string;
  detail: string;
  run(): void;
}

export interface PickerRequest {
  /** Where it opens, in the window. */
  x: number;
  y: number;
  title: string;
  items: PickerItem[];
}

const WIDTH = 280;
const HEIGHT = 340;
const EDGE = 8;

export function FlowPicker({ request, close }: { request: PickerRequest; close(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const items = request.items.filter((i) => i.label.toLowerCase().includes(wanted) || i.detail.toLowerCase().includes(wanted));
  const opener = useRef<Element | null>(null);

  useLayoutEffect(() => {
    opener.current = document.activeElement;
    box.current?.querySelector<HTMLElement>("input")?.focus();
    return () => {
      // Only if nothing else took it: what was chosen may have moved the focus on.
      if (document.activeElement === document.body && opener.current instanceof HTMLElement) opener.current.focus();
    };
  }, []);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !box.current?.contains(e.target)) close();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [close]);

  /** step moves the focus through the field and the choices. */
  const step = (by: 1 | -1) => {
    const stops = [...(box.current?.querySelectorAll<HTMLElement>("input, button") ?? [])];
    stops[(stops.indexOf(document.activeElement as HTMLElement) + by + stops.length) % stops.length]?.focus();
  };
  const choose = (item: PickerItem | undefined) => {
    if (!item) return;
    close();
    item.run();
  };
  return (
    <div
      ref={box}
      class="flow-picker"
      role="dialog"
      aria-labelledby={id}
      style={{ left: `${Math.max(EDGE, Math.min(request.x, window.innerWidth - WIDTH - EDGE))}px`, top: `${Math.max(EDGE, Math.min(request.y, window.innerHeight - HEIGHT - EDGE))}px` }}
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
        else if (e.key === "ArrowDown") step(1);
        else if (e.key === "ArrowUp") step(-1);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <h3 id={id} class="flow-picker__title">
        {request.title}
      </h3>
      <input
        type="search"
        aria-label="Find a screen"
        placeholder="Find a screen"
        value={query}
        onInput={(e) => setQuery(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          choose(items[0]);
        }}
      />
      <ul>
        {items.map((item, i) => (
          <li key={i}>
            <button type="button" onClick={() => choose(item)}>
              <span>{item.label}</span>
              {item.detail ? <small>{item.detail}</small> : null}
            </button>
          </li>
        ))}
      </ul>
      {items.length === 0 ? <p class="view__note">No screen matches.</p> : null}
    </div>
  );
}
