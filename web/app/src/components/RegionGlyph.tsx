// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A region tree drawn small, for the library: boxes where core's wireframe
// draws boxes, stacked or side by side as it lays them out, in the label's
// colour. It is a glyph, not the wireframe: a region kind has no drawing of
// its own, and a widget shows its glyph until core's drawing of it
// (renderWidget) lands, or for good when core could not draw it.
// It is decorative (aria-hidden): the item's name and description say what
// it is.

import type { JSX } from "preact";
import type { Region } from "@c65llc/starboard-core";

/** The glyph's own units; CSS sizes it. */
export const GLYPH_W = 48;
export const GLYPH_H = 32;

const SIDE_BY_SIDE = new Set(["row", "bar"]);
const NAV = new Set(["tabs", "nav", "menu"]);
const FRAMED = new Set(["section", "card", "form", "list", "bar", "field", "banner", "media", "map", "action", "tabs", "menu", "nav"]);
const PAD = 2;
const MAX_DEPTH = 4;

type Out = JSX.Element[];

function rect(out: Out, x: number, y: number, w: number, h: number, cls: string, r = 1) {
  if (w <= 0.5 || h <= 0.5) return;
  out.push(<rect class={cls} x={x} y={y} width={w} height={h} rx={r} />);
}

function line(out: Out, x: number, y: number, w: number, cls = "glyph__ink") {
  if (w <= 0.5) return;
  out.push(<rect class={cls} x={x} y={y} width={w} height={1.2} rx={0.6} />);
}

/** leaf draws a region with nothing inside it, as its kind looks. */
function leaf(out: Out, kind: string, x: number, y: number, w: number, h: number) {
  const mid = y + h / 2;
  switch (kind) {
    case "header":
      out.push(<rect class="glyph__ink" x={x} y={mid - Math.min(2, h / 3)} width={w * 0.7} height={Math.min(4, (h * 2) / 3)} rx={1} />);
      return;
    case "text":
      line(out, x, mid - (h > 6 ? 2 : 0.6), w * 0.9);
      if (h > 6) line(out, x, mid + 1, w * 0.6);
      return;
    case "media":
    case "map":
      rect(out, x, y, w, h, "glyph__frame");
      out.push(<path class="glyph__stroke" d={`M${x} ${y}L${x + w} ${y + h}M${x + w} ${y}L${x} ${y + h}`} />);
      return;
    case "primary-action":
      rect(out, x, y + Math.max(0, h / 2 - 3), w, Math.min(h, 6), "glyph__ink", 2);
      return;
    case "action":
      rect(out, x, y + Math.max(0, h / 2 - 3), w, Math.min(h, 6), "glyph__frame", 2);
      return;
    case "field":
      rect(out, x, y + Math.max(0, h / 2 - 3), w, Math.min(h, 6), "glyph__frame", 1);
      line(out, x + 1.5, mid - 0.6, w * 0.4, "glyph__soft");
      return;
    case "banner":
      rect(out, x, y + Math.max(0, h / 2 - 3), w, Math.min(h, 6), "glyph__fill", 1);
      return;
    case "form": {
      rect(out, x, y, w, h, "glyph__frame");
      const n = Math.max(1, Math.min(3, Math.floor((h - PAD) / 5)));
      for (let i = 0; i < n; i++) rect(out, x + PAD, y + PAD + i * 5, w - 2 * PAD, 3.5, "glyph__soft", 1);
      return;
    }
    default:
      rect(out, x, y, w, h, "glyph__frame");
  }
}

/** draw lays r out in the box, and what it holds inside it. */
function draw(out: Out, r: Region, x: number, y: number, w: number, h: number, depth: number) {
  if (w < 2 || h < 2) return;
  if (NAV.has(r.kind)) {
    const n = Math.max(2, Math.min(5, r.items.length || 3));
    const across = r.kind !== "nav";
    rect(out, x, y, w, h, "glyph__fill");
    for (let i = 0; i < n; i++) {
      if (across) line(out, x + PAD + (i * (w - PAD)) / n, y + h / 2 - 0.6, (w - PAD) / n - PAD, i === 0 ? "glyph__ink" : "glyph__soft");
      else line(out, x + PAD, y + PAD + 1 + i * Math.min(4, (h - 2 * PAD) / n), w * 0.6, i === 0 ? "glyph__ink" : "glyph__soft");
    }
    return;
  }
  const inside = r.kind === "list" ? (r.item ? [r.item, r.item, r.item] : []) : r.children;
  if (inside.length === 0 || depth >= MAX_DEPTH) {
    if (r.kind === "list" || ["column", "row", "section", "card", "bar"].includes(r.kind)) {
      // An empty container (or a kind on its own): its frame, with stand-ins for what goes in it.
      if (FRAMED.has(r.kind)) rect(out, x, y, w, h, r.kind === "bar" ? "glyph__fill" : "glyph__frame");
      const across = SIDE_BY_SIDE.has(r.kind);
      const n = 3;
      for (let i = 0; i < n; i++) {
        if (across) rect(out, x + PAD + (i * (w - PAD)) / n, y + PAD, (w - PAD) / n - PAD, h - 2 * PAD, "glyph__soft", 1);
        else rect(out, x + PAD, y + PAD + (i * (h - PAD)) / n, w - 2 * PAD, (h - PAD) / n - PAD, "glyph__soft", 1);
      }
      return;
    }
    leaf(out, r.kind, x, y, w, h);
    return;
  }
  const framed = FRAMED.has(r.kind);
  if (framed) rect(out, x, y, w, h, r.kind === "bar" ? "glyph__fill" : "glyph__frame");
  const p = framed ? PAD : 0;
  const across = SIDE_BY_SIDE.has(r.kind);
  const n = inside.length;
  const span = (across ? w : h) - 2 * p - (n - 1) * PAD;
  const each = span / n;
  inside.forEach((c, i) => {
    const at = p + i * (each + PAD);
    if (across) draw(out, c, x + at, y + p, each, h - 2 * p, depth + 1);
    else draw(out, c, x + p, y + at, w - 2 * p, each, depth + 1);
  });
}

/** RegionGlyph is region drawn small. */
export function RegionGlyph({ region }: { region: Region }) {
  const out: Out = [];
  draw(out, region, 1, 1, GLYPH_W - 2, GLYPH_H - 2, 0);
  return (
    <svg class="glyph" viewBox={`0 0 ${GLYPH_W} ${GLYPH_H}`} aria-hidden="true" focusable="false">
      {out}
    </svg>
  );
}
