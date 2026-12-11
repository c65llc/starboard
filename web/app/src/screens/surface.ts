// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What the canvas needs to know of the surface core drew the wireframe on:
// which of the two ink sets is the inner ring of an indicator drawn over it
// (rulings 8, L and M).

import { DARK_INK, KINDS, LIGHT_INK } from "./inks.ts";
import type { Kind } from "./inks.ts";

/**
 * luminance is the WCAG relative luminance (0 black, 1 white) of hex, a
 * #RRGGBB or #RRGGBBAA colour as core writes one; the alpha is not part of it
 * (composite it over what is under it first).
 * Anything else is white, the neutral surface.
 */
export function luminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})(?:[0-9a-f]{2})?$/i.exec(hex);
  if (!m) return 1;
  const [r = 255, g = 255, b = 255] = [m[1], m[2], m[3]].map((h) => {
    const c = parseInt(h ?? "ff", 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** contrast is the WCAG contrast ratio of two colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** weakest is the lowest contrast any ink of the set has against the surface. */
export const weakest = (inks: Readonly<Record<Kind, string>>, surface: string): number =>
  Math.min(...KINDS.map((k) => contrast(inks[k], surface)));

/**
 * composite is what shows of hex, a #RRGGBBAA colour, drawn over the opaque
 * #RRGGBB colour under, as #RRGGBB (sRGB source-over, as the browser blends
 * the stage's background over the page). An opaque colour is itself; one
 * that is neither form, or an under that is not #RRGGBB, is left as it is.
 */
export function composite(hex: string, under: string): string {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex);
  const u = /^#([0-9a-f]{6})$/i.exec(under);
  if (!m || !u) return hex;
  const top = m[1] ?? "";
  if (m[2] === undefined) return `#${top.toLowerCase()}`;
  const a = parseInt(m[2], 16) / 255;
  const bottom = u[1] ?? "";
  const channel = (i: number) => {
    const c = parseInt(top.slice(i, i + 2), 16) * a + parseInt(bottom.slice(i, i + 2), 16) * (1 - a);
    return Math.round(c).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(2)}${channel(4)}`;
}

/**
 * isDark reports whether the light ink is the inner ring on this surface,
 * as it shows over chrome (the page under the stage; white when not given):
 * the set whose weakest ink has the higher contrast (rulings L and M). The
 * other set is the outer ring, so one of the two always clears 3:1.
 */
export const isDark = (hex: string, chrome = "#ffffff"): boolean => {
  const shown = composite(hex, chrome);
  return weakest(LIGHT_INK, shown) > weakest(DARK_INK, shown);
};

/** ring is the better contrast either ring of an indicator of the kind has against the surface. */
export const ring = (kind: Kind, surface: string): number =>
  Math.max(contrast(DARK_INK[kind], surface), contrast(LIGHT_INK[kind], surface));

/**
 * cssHex is an opaque CSS colour as #rrggbb: a #rrggbb is itself, and an
 * oklch() (as src/generated/chrome.css writes the chrome's colours) is
 * converted through OKLab and linear sRGB, clamped to the gamut. Anything
 * else, or a translucent oklch(), is fallback.
 */
export function cssHex(value: string, fallback = "#ffffff"): string {
  const v = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  const m = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*\)$/i.exec(v);
  if (!m) return fallback;
  const l = Number(m[1]) / (m[2] === "%" ? 100 : 1);
  const c = Number(m[3]);
  const h = (Number(m[4]) * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  const hex = linear.map((x) => {
    const clamped = Math.min(1, Math.max(0, x));
    const srgb = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
    return Math.round(srgb * 255)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${hex.join("")}`;
}
