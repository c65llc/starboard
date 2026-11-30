// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The canvas's indicator inks, written once. Each indicator (selected,
// focused, invalid) is drawn in two tones, a dark ink and a light one, one
// ring inside the other, so that over any surface at least one ring holds
// 3:1 (WCAG 1.4.11; ruling M). The pairs are dark enough and light enough
// that their contrast bands overlap: a dark ink of relative luminance about
// 0.02 holds 3:1 on any surface from about 0.20 up, a light one of about
// 0.6 or more on any surface up to about 0.25. canvas.css reads them as
// custom properties set by inkVars on the stage; it declares no colour of
// its own for them.

export type Kind = "select" | "focus" | "invalid";

/** DARK_INK is what is drawn over a light surface; LIGHT_INK over a dark one. */
export const DARK_INK: Readonly<Record<Kind, string>> = { select: "#06301f", focus: "#0f2a47", invalid: "#560805" };
export const LIGHT_INK: Readonly<Record<Kind, string>> = { select: "#8ff0c4", focus: "#b3d4fb", invalid: "#ffc9c3" };

export const KINDS: readonly Kind[] = ["select", "focus", "invalid"];

/** inkVars is the six custom properties canvas.css picks its rings from. */
export const inkVars: Record<string, string> = Object.fromEntries(
  KINDS.flatMap((k) => [
    [`--canvas-${k}-on-light`, DARK_INK[k]],
    [`--canvas-${k}-on-dark`, LIGHT_INK[k]],
  ]),
);
