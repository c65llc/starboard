// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The project's screens beside the flow canvas: each is dragged onto it, or
// pressed to add it (after the selected card, when there is one).

import type { RefObject } from "preact";
import { useState } from "preact/hooks";
import type { Screen } from "@c65llc/starboard-core";

import type { FlowCanvasPort } from "./FlowCanvas.tsx";

interface Props {
  screens: readonly Screen[];
  thumb(screen: string): string | undefined;
  port: RefObject<FlowCanvasPort | null>;
  add(screen: string): void;
}

export function ScreenPalette({ screens, thumb, port, add }: Props) {
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const shown = screens.filter((s) => s.id.toLowerCase().includes(wanted) || s.title.toLowerCase().includes(wanted));
  return (
    <section class="screen-palette" aria-labelledby="screen-palette-title">
      <h2 id="screen-palette-title" class="flow-list__title">
        Screens
      </h2>
      {screens.length === 0 ? (
        <p class="flow-list__empty">No screens yet: add one in Screens, then use it here.</p>
      ) : (
        <>
          <input class="screen-palette__find" type="search" aria-label="Find a screen to add" placeholder="Find a screen" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
          <p class="flow-list__empty">Drag one onto the flow, or press it to add it.</p>
          <ul class="screen-palette__list">
            {shown.map((s) => {
              const src = thumb(s.id);
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    class="screen-palette__item"
                    onPointerDown={(e) => {
                      if (e.button === 0 && e.isPrimary && e.pointerType !== "touch") port.current?.begin(e, s.id);
                    }}
                    onClick={() => add(s.id)}
                  >
                    <span class="flow-card__thumb">{src ? <img src={src} alt="" draggable={false} /> : null}</span>
                    <span class="screen-palette__names">
                      <span>{s.title || s.id}</span>
                      <code>{s.id}</code>
                      <span class="visually-hidden">, add to the flow</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {shown.length === 0 ? <p class="flow-list__empty">No screen matches.</p> : null}
        </>
      )}
    </section>
  );
}
