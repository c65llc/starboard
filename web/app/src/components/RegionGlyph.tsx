// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A region tree drawn small, for the library: boxes where core's wireframe
// draws boxes, stacked or side by side as it lays them out, in the label's
// colour. It is a glyph, not the wireframe: each region kind has a drawing
// of its own here, in the same neutral greys, and a widget shows its glyph
// until core's drawing of it (renderWidget) lands, or for good when core
// could not draw it.
// It is decorative (aria-hidden): the item's name and description say what
// it is.

import type { JSX } from "preact";
import type { Region } from "@c65llc/starboard-core";

/** The glyph's own units; CSS sizes it. */
export const GLYPH_W = 48;
export const GLYPH_H = 32;

/** Kinds whose children sit side by side. */
const SIDE_BY_SIDE = new Set(["row", "bar", "footer", "split", "sidebar", "carousel", "wrap"]);
const NAV = new Set(["tabs", "nav", "menu"]);
/** Kinds drawn with a frame around what they hold. */
const FRAMED = new Set([
  "section", "card", "form", "list", "field", "banner", "media", "map", "action",
  "split", "scroll", "freeform", "popover", "tab-group", "accordion", "disclosure",
]);
/** Kinds drawn on a quiet fill around what they hold. */
const FILLED = new Set(["bar", "footer"]);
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

function stroke(out: Out, d: string) {
  out.push(<path class="glyph__stroke" d={d} />);
}

function dot(out: Out, cx: number, cy: number, r: number, cls: string) {
  out.push(<circle class={cls} cx={cx} cy={cy} r={r} />);
}

/** chevron is a small open caret at (cx, cy), pointing down when open, right when not. */
function chevron(out: Out, cx: number, cy: number, open: boolean) {
  const s = 1.3;
  stroke(out, open ? `M${cx - s} ${cy - s / 2}L${cx} ${cy + s / 2}L${cx + s} ${cy - s / 2}` : `M${cx - s / 2} ${cy - s}L${cx + s / 2} ${cy}L${cx - s / 2} ${cy + s}`);
}

/** stack is n quiet blocks top to bottom (across: side by side) inside the box, for what a container holds. */
function stack(out: Out, x: number, y: number, w: number, h: number, n: number, across: boolean) {
  for (let i = 0; i < n; i++) {
    if (across) rect(out, x + (i * (w + PAD)) / n, y, (w + PAD) / n - PAD, h, "glyph__soft", 1);
    else rect(out, x, y + (i * (h + PAD)) / n, w, (h + PAD) / n - PAD, "glyph__soft", 1);
  }
}

/**
 * empty draws a region with nothing inside it as its kind looks: a
 * container with stand-ins for what goes in it, anything else as itself.
 * Every kind the library offers has a drawing of its own here (the unit
 * test holds it to that); a kind it does not know is a plain frame.
 */
function empty(out: Out, kind: string, x: number, y: number, w: number, h: number) {
  const mid = y + h / 2;
  const P = PAD;
  switch (kind) {
    // --- layout ---------------------------------------------------------
    case "column":
      stack(out, x + P, y + P, w - 2 * P, h - 2 * P, 3, false);
      return;
    case "row":
      stack(out, x + P, y + P, w - 2 * P, h - 2 * P, 3, true);
      return;
    case "section":
      rect(out, x, y, w, h, "glyph__frame");
      stack(out, x + P, y + P, w - 2 * P, h - 2 * P, 3, false);
      return;
    case "bar":
      rect(out, x, y, w, h, "glyph__fill");
      stack(out, x + P, y + P, w - 2 * P, h - 2 * P, 3, true);
      return;
    case "grid": {
      const cols = 3;
      const rows = 2;
      const cw = (w - 2 * P - (cols - 1) * P) / cols;
      const ch = (h - 2 * P - (rows - 1) * P) / rows;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) rect(out, x + P + c * (cw + P), y + P + r * (ch + P), cw, ch, "glyph__soft", 1);
      return;
    }
    case "wrap": {
      // Chips of uneven widths, flowing onto a new line when the last would not fit.
      const widths = [0.3, 0.22, 0.34, 0.26, 0.4, 0.18, 0.28];
      const ch = Math.min(5, (h - 2 * P - 2 * P) / 3);
      let cx = x + P;
      let cy = y + P;
      for (const f of widths) {
        const cw = (w - 2 * P) * f;
        if (cx + cw > x + w - P + 0.01) {
          cx = x + P;
          cy += ch + P;
        }
        if (cy + ch > y + h - P + 0.01) break;
        rect(out, cx, cy, cw, ch, "glyph__soft", ch / 2);
        cx += cw + P;
      }
      return;
    }
    case "split": {
      rect(out, x, y, w, h, "glyph__frame");
      const at = x + w * 0.42;
      stroke(out, `M${at} ${y}L${at} ${y + h}`);
      stack(out, x + P, y + P, at - x - 2 * P, h - 2 * P, 2, false);
      stack(out, at + P, y + P, x + w - at - 2 * P, h - 2 * P, 3, false);
      return;
    }
    case "sidebar": {
      const side = Math.min(w / 3, 16);
      rect(out, x, y, side, h, "glyph__fill");
      for (let i = 0; i < 3; i++) line(out, x + P, y + P + 1 + i * 4, side - 2 * P, i === 0 ? "glyph__ink" : "glyph__soft");
      stack(out, x + side + P, y + P, w - side - 2 * P, h - 2 * P, 2, false);
      return;
    }
    case "scroll": {
      rect(out, x, y, w, h, "glyph__frame");
      // Rows run on past the bottom edge; the thumb on the right says it scrolls.
      const rh = 6;
      for (let ry = y + P; ry < y + h - P; ry += rh + P) rect(out, x + P, ry, w - 3 * P - 2, Math.min(rh, y + h - P - ry), "glyph__soft", 1);
      rect(out, x + w - P - 1.5, y + P, 1.5, h * 0.4, "glyph__ink", 0.75);
      return;
    }
    case "carousel": {
      const cw = w * 0.56;
      const ch = h - 2 * P - 4;
      rect(out, x + (w - cw) / 2, y + P, cw, ch, "glyph__frame", 2);
      // The neighbours, cut off at the edges.
      rect(out, x, y + P + 2, (w - cw) / 2 - P, ch - 4, "glyph__soft", 1);
      rect(out, x + (w + cw) / 2 + P, y + P + 2, (w - cw) / 2 - P, ch - 4, "glyph__soft", 1);
      for (let i = 0; i < 3; i++) dot(out, x + w / 2 + (i - 1) * 3, y + h - 1.5, 0.9, i === 0 ? "glyph__ink" : "glyph__soft");
      return;
    }
    case "overlay":
      rect(out, x, y, w * 0.7, h * 0.72, "glyph__soft", 1);
      // The top layer hides what it covers.
      rect(out, x + w * 0.3, y + h * 0.28, w * 0.7, h * 0.72, "glyph__ground", 1);
      rect(out, x + w * 0.3, y + h * 0.28, w * 0.7, h * 0.72, "glyph__frame", 1);
      line(out, x + w * 0.3 + P, y + h * 0.28 + P, w * 0.35);
      return;
    case "freeform":
      rect(out, x, y, w, h, "glyph__frame");
      rect(out, x + w * 0.08, y + h * 0.15, w * 0.32, h * 0.3, "glyph__soft", 1);
      rect(out, x + w * 0.5, y + h * 0.08, w * 0.4, h * 0.22, "glyph__soft", 1);
      rect(out, x + w * 0.3, y + h * 0.58, w * 0.45, h * 0.3, "glyph__soft", 1);
      // A crosshair: placed by position, not by flow.
      stroke(out, `M${x + w * 0.24} ${y + h * 0.15 - 1.5}L${x + w * 0.24} ${y + h * 0.15 + 1.5}M${x + w * 0.08 - 1.5} ${y + h * 0.3}L${x + w * 0.08 + 1.5} ${y + h * 0.3}`);
      return;
    case "footer": {
      const fh = Math.min(h / 3, 9);
      stroke(out, `M${x} ${y + h - fh}L${x + w} ${y + h - fh}`);
      rect(out, x, y + h - fh, w, fh, "glyph__fill", 0);
      for (let i = 0; i < 3; i++) line(out, x + P + (i * (w - P)) / 3, y + h - fh / 2 - 0.6, (w - P) / 3 - 2 * P, "glyph__soft");
      return;
    }
    case "spacer":
      rect(out, x + P, y, w - 2 * P, h * 0.22, "glyph__soft", 1);
      rect(out, x + P, y + h * 0.78, w - 2 * P, h * 0.22, "glyph__soft", 1);
      // The gap, measured: a dimension line with end ticks.
      stroke(out, `M${x + w / 2} ${y + h * 0.3}L${x + w / 2} ${y + h * 0.7}M${x + w / 2 - 2} ${y + h * 0.3}L${x + w / 2 + 2} ${y + h * 0.3}M${x + w / 2 - 2} ${y + h * 0.7}L${x + w / 2 + 2} ${y + h * 0.7}`);
      return;
    case "divider":
      rect(out, x + P, y, w - 2 * P, h * 0.32, "glyph__soft", 1);
      line(out, x, mid - 0.6, w);
      rect(out, x + P, y + h * 0.68, w - 2 * P, h * 0.32, "glyph__soft", 1);
      return;
    // --- navigation -----------------------------------------------------
    case "tab-group": {
      const th = 5;
      for (let i = 0; i < 3; i++) line(out, x + P + i * ((w - P) / 3), y + 1.5, (w - P) / 3 - 2 * P, i === 0 ? "glyph__ink" : "glyph__soft");
      line(out, x + P, y + th - 1, (w - P) / 3 - 2 * P);
      rect(out, x, y + th, w, h - th, "glyph__frame");
      stack(out, x + P, y + th + P, w - 2 * P, h - th - 2 * P, 2, false);
      return;
    }
    case "accordion": {
      const rh = 5;
      const open = h - 3 * rh - 2 * P;
      // The first section open, the others shut.
      rect(out, x, y, w, rh + open, "glyph__frame");
      line(out, x + P, y + rh / 2 - 0.6, w * 0.4);
      chevron(out, x + w - 3, y + rh / 2, true);
      rect(out, x + P, y + rh, w - 2 * P, open - P, "glyph__soft", 1);
      for (let i = 0; i < 2; i++) {
        const ry = y + rh + open + P + i * (rh + P);
        rect(out, x, ry, w, rh, "glyph__frame");
        line(out, x + P, ry + rh / 2 - 0.6, w * 0.35, "glyph__soft");
        chevron(out, x + w - 3, ry + rh / 2, false);
      }
      return;
    }
    case "disclosure": {
      const rh = 6;
      chevron(out, x + 2, y + rh / 2, true);
      line(out, x + 5, y + rh / 2 - 0.6, w * 0.45);
      rect(out, x, y + rh + 1, w, h - rh - 1, "glyph__frame");
      stack(out, x + P, y + rh + 1 + P, w - 2 * P, h - rh - 1 - 2 * P, 2, false);
      return;
    }
    // --- content --------------------------------------------------------
    case "header":
      out.push(<rect class="glyph__ink" x={x} y={mid - Math.min(2, h / 3)} width={w * 0.7} height={Math.min(4, (h * 2) / 3)} rx={1} />);
      return;
    case "text":
      line(out, x, mid - (h > 6 ? 2 : 0.6), w * 0.9);
      if (h > 6) line(out, x, mid + 1, w * 0.6);
      return;
    case "list": {
      rect(out, x, y, w, h, "glyph__frame");
      const rh = (h - P) / 3;
      for (let i = 0; i < 3; i++) {
        const ry = y + P / 2 + i * rh;
        dot(out, x + P + 1.5, ry + rh / 2, Math.min(1.5, rh / 3), "glyph__soft");
        line(out, x + P + 4.5, ry + rh / 2 - 0.6, w * 0.55, i === 0 ? "glyph__ink" : "glyph__soft");
        if (i > 0) stroke(out, `M${x + P} ${ry}L${x + w - P} ${ry}`);
      }
      return;
    }
    case "card":
      rect(out, x, y, w, h, "glyph__frame", 2.5);
      rect(out, x + P, y + P, w - 2 * P, h * 0.45, "glyph__fill", 1);
      line(out, x + P, y + P + h * 0.45 + 2, w * 0.55);
      line(out, x + P, y + P + h * 0.45 + 5, w * 0.4, "glyph__soft");
      return;
    case "media":
      rect(out, x, y, w, h, "glyph__frame");
      stroke(out, `M${x} ${y}L${x + w} ${y + h}M${x + w} ${y}L${x} ${y + h}`);
      return;
    case "map":
      rect(out, x, y, w, h, "glyph__frame");
      // A road, and a pin on it.
      stroke(out, `M${x} ${y + h * 0.7}C${x + w * 0.3} ${y + h * 0.4} ${x + w * 0.6} ${y + h * 0.95} ${x + w} ${y + h * 0.3}`);
      dot(out, x + w * 0.55, y + h * 0.38, Math.min(2.2, h / 6), "glyph__ink");
      return;
    case "banner":
      rect(out, x, y + Math.max(0, h / 2 - 3), w, Math.min(h, 6), "glyph__fill", 1);
      return;
    case "popover": {
      const bh = h * 0.6;
      rect(out, x + w * 0.1, y, w * 0.7, bh, "glyph__frame", 1.5);
      // The pointer, down to what opened it.
      stroke(out, `M${x + w * 0.22} ${y + bh}L${x + w * 0.27} ${y + bh + 2.5}L${x + w * 0.32} ${y + bh}`);
      line(out, x + w * 0.1 + P, y + P + 1, w * 0.4);
      line(out, x + w * 0.1 + P, y + P + 5, w * 0.3, "glyph__soft");
      rect(out, x + w * 0.12, y + h - 5, w * 0.3, 5, "glyph__soft", 2);
      return;
    }
    // --- controls -------------------------------------------------------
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

/** nav draws a tab bar (tabs), a sidebar (nav) or a menu with n items. */
function nav(out: Out, kind: string, n: number, x: number, y: number, w: number, h: number) {
  if (kind === "menu") {
    // A closed picker, and the list it drops.
    const fh = Math.min(6, h / 3);
    rect(out, x, y, w * 0.6, fh, "glyph__frame", 1);
    chevron(out, x + w * 0.6 - 2.5, y + fh / 2, true);
    const lh = h - fh - 1;
    rect(out, x, y + fh + 1, w * 0.75, lh, "glyph__fill", 1);
    for (let i = 0; i < n; i++) line(out, x + PAD, y + fh + 1 + PAD + i * Math.min(4, (lh - 2 * PAD) / n), w * 0.45, i === 0 ? "glyph__ink" : "glyph__soft");
    return;
  }
  const across = kind === "tabs";
  rect(out, x, y, w, h, "glyph__fill");
  for (let i = 0; i < n; i++) {
    if (across) line(out, x + PAD + (i * (w - PAD)) / n, y + h / 2 - 0.6, (w - PAD) / n - PAD, i === 0 ? "glyph__ink" : "glyph__soft");
    else line(out, x + PAD, y + PAD + 1 + i * Math.min(4, (h - 2 * PAD) / n), w * 0.6, i === 0 ? "glyph__ink" : "glyph__soft");
  }
}

/** draw lays r out in the box, and what it holds inside it. */
function draw(out: Out, r: Region, x: number, y: number, w: number, h: number, depth: number) {
  if (w < 2 || h < 2) return;
  if (NAV.has(r.kind)) {
    nav(out, r.kind, Math.max(2, Math.min(5, r.items.length || 3)), x, y, w, h);
    return;
  }
  const inside = r.kind === "list" ? (r.item ? [r.item, r.item, r.item] : []) : r.children;
  if (inside.length === 0 || depth >= MAX_DEPTH) {
    empty(out, r.kind, x, y, w, h);
    return;
  }
  if (FRAMED.has(r.kind)) rect(out, x, y, w, h, "glyph__frame", r.kind === "card" ? 2.5 : 1);
  else if (FILLED.has(r.kind)) rect(out, x, y, w, h, "glyph__fill");
  const p = FRAMED.has(r.kind) || FILLED.has(r.kind) ? PAD : 0;
  const n = inside.length;
  if (r.kind === "overlay") {
    // Layered: each child a little further in, over the one before.
    inside.forEach((c, i) => {
      const off = (i * Math.min(w, h)) / (n * 3);
      draw(out, c, x + off, y + off, w - (n - 1) * (Math.min(w, h) / (n * 3)), h - (n - 1) * (Math.min(w, h) / (n * 3)), depth + 1);
    });
    return;
  }
  if (r.kind === "grid") {
    const cols = Math.min(n, 2);
    const rows = Math.ceil(n / cols);
    const cw = (w - 2 * p - (cols - 1) * PAD) / cols;
    const ch = (h - 2 * p - (rows - 1) * PAD) / rows;
    inside.forEach((c, i) => draw(out, c, x + p + (i % cols) * (cw + PAD), y + p + Math.floor(i / cols) * (ch + PAD), cw, ch, depth + 1));
    return;
  }
  if (r.kind === "sidebar" && n > 1) {
    // The first child is the side pane, a third of the width; the rest share what is left.
    const side = (w - 2 * p) / 3;
    draw(out, inside[0] as Region, x + p, y + p, side - PAD, h - 2 * p, depth + 1);
    const rest = inside.slice(1);
    const each = (h - 2 * p - (rest.length - 1) * PAD) / rest.length;
    rest.forEach((c, i) => draw(out, c, x + p + side, y + p + i * (each + PAD), w - 2 * p - side, each, depth + 1));
    return;
  }
  const across = SIDE_BY_SIDE.has(r.kind);
  const span = (across ? w : h) - 2 * p - (n - 1) * PAD;
  const each = span / n;
  inside.forEach((c, i) => {
    const at = p + i * (each + PAD);
    if (across) draw(out, c, x + at, y + p, each, h - 2 * p, depth + 1);
    else draw(out, c, x + p, y + at, w - 2 * p, each, depth + 1);
  });
}

/** glyphShapes is region drawn small: the SVG shapes inside the glyph's box. */
export function glyphShapes(region: Region): JSX.Element[] {
  const out: Out = [];
  draw(out, region, 1, 1, GLYPH_W - 2, GLYPH_H - 2, 0);
  return out;
}

/** RegionGlyph is region drawn small. */
export function RegionGlyph({ region }: { region: Region }) {
  return (
    <svg class="glyph" viewBox={`0 0 ${GLYPH_W} ${GLYPH_H}`} aria-hidden="true" focusable="false">
      {glyphShapes(region)}
    </svg>
  );
}
