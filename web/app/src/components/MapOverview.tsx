// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { RefObject } from "preact";
import { useLayoutEffect, useMemo, useState } from "preact/hooks";

import type { MapLayout } from "../map/layout.ts";
import { centredScroll, overviewViewport } from "../map/zoom.ts";
import type { Rect } from "../map/zoom.ts";

const directions: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

/** A small view of the whole graph. It follows the actual scroll box and pans that box only. */
export function MapOverview({ layout, body }: { layout: MapLayout; body: RefObject<HTMLDivElement | null> }) {
  const [viewport, setViewport] = useState<Rect | null>(null);
  const outline = useMemo(() => layout.nodes.map(({ x, y, width, height }) =>
    "M" + x + " " + y + "h" + width + "v" + height + "h-" + width + "Z").join(""), [layout]);
  const scrollbox = () => body.current?.querySelector<HTMLElement>(".map__scroll");
  useLayoutEffect(() => {
    const box = scrollbox();
    const drawing = box?.querySelector<HTMLElement>(".map__sizer");
    if (!box || !drawing) return;
    const sync = () => {
      const zoom = drawing.getBoundingClientRect().width / layout.width;
      if (zoom <= 0) return;
      const next = overviewViewport(layout, {
        width: box.clientWidth, height: box.clientHeight, left: box.scrollLeft, top: box.scrollTop,
      }, zoom);
      setViewport(previous => previous && previous.x === next.x && previous.y === next.y &&
        previous.width === next.width && previous.height === next.height ? previous : next);
    };
    const observer = new ResizeObserver(sync);
    observer.observe(box);
    observer.observe(drawing);
    box.addEventListener("scroll", sync, { passive: true });
    sync();
    return () => {
      observer.disconnect();
      box.removeEventListener("scroll", sync);
    };
  }, [body, layout]);

  return (
    <button type="button" class="studio-map-overview" aria-label="Pan map from overview" title="Pan the map · Arrow keys"
      onKeyDown={event => {
        const box = scrollbox();
        const direction = directions[event.key];
        if (!box || !direction) return;
        event.preventDefault();
        box.scrollBy(direction[0] * box.clientWidth / 2, direction[1] * box.clientHeight / 2);
      }}
      onClick={event => {
        const box = scrollbox();
        const drawing = box?.querySelector<HTMLElement>(".map__sizer");
        const svg = event.currentTarget.querySelector("svg")?.getBoundingClientRect();
        if (!box || !drawing || !svg || svg.width <= 0 || svg.height <= 0) return;
        const point = event.detail === 0
          ? { x: layout.width / 2, y: layout.height / 2 }
          : { x: (event.clientX - svg.left) / svg.width * layout.width, y: (event.clientY - svg.top) / svg.height * layout.height };
        const view = { width: box.clientWidth, height: box.clientHeight };
        box.scrollTo(centredScroll(view, { ...point, width: 0, height: 0 }, drawing.getBoundingClientRect().width / layout.width));
      }}
    >
      <svg viewBox={["0", "0", layout.width, layout.height].join(" ")} preserveAspectRatio="none" aria-hidden="true">
        <path class="studio-map-overview__nodes" d={outline} />
        {viewport ? <rect class="studio-map-overview__viewport" {...viewport} vector-effect="non-scaling-stroke" /> : null}
      </svg>
    </button>
  );
}
