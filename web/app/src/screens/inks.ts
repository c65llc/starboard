// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The canvas's indicator inks, written once. Each indicator (selected,
// focused, invalid) is drawn in two tones, a dark ink and a light one, one
// ring inside the other, so that over any surface at least one ring holds
// 3:1 (WCAG 1.4.11; ruling M). canvas.css reads them as custom properties
// set by inkVars on the stage; it declares no colour of its own for them.
//
// Why these (the design pass of #51). Contrast is a matter of luminance
// alone, so the guarantee fixes how dark and how light the pair must be: a
// dark ink of luminance d and a light one of luminance l both fall below 3:1
// on some surface unless (l + 0.05) >= 9 (d + 0.05), and the worst surface
// (the one between them, near #777777) gets sqrt((l + 0.05) / (d + 0.05)).
// Every pair here is d = 0.022, l = 0.70, so each holds at least 3.2:1 on
// the worst surface (before this pass focus fell to 3.1). Within those
// luminances, the invalid inks are the most chromatic sRGB red (OKLCH hue
// 27); pushing either luminance toward the middle to buy more hue would
// break the guarantee. Measured, the better ring of the
// two (the one that must hold 3:1), selected / focus / invalid:
//   #ffffff 14.6 / 14.6 / 14.6   (the dark ink, inside)
//   #777777  3.3 /  3.3 /  3.3   (near the worst case, 3.24 on a grey)
//   #121212 13.4 / 13.4 / 13.4   (the light ink, inside)
//   #3b82f6  4.0 /  4.0 /  4.0
//   #e11d48  3.4 /  3.4 /  3.4
// The chrome has no colour accent (@ruling:chrome-no-accent, Dec 2026):
// selected and focused are both near-black with a light-grey halo (or the
// reverse on a dark surface), at the same luminances (#2a2a2a is 0.023,
// #dadada 0.70), and differ by geometry alone (canvas.css; ruling O):
// selected sits at offset 0, focused at offset 2px. Invalid keeps its red,
// as the chrome's error glyphs do. Hover shares the
// select inks, as a thin dashed ring: a preview of selecting, told apart
// by its weight and dashes rather than a fourth hue.

export type Kind = "select" | "focus" | "invalid";

/** DARK_INK is what is drawn over a light surface; LIGHT_INK over a dark one. */
export const DARK_INK: Readonly<Record<Kind, string>> = { select: "#2a2a2a", focus: "#2a2a2a", invalid: "#5a0004" };
export const LIGHT_INK: Readonly<Record<Kind, string>> = { select: "#dadada", focus: "#dadada", invalid: "#fecfc9" };

export const KINDS: readonly Kind[] = ["select", "focus", "invalid"];

/** inkVars is the six custom properties canvas.css picks its rings from. */
export const inkVars: Record<string, string> = Object.fromEntries(
  KINDS.flatMap((k) => [
    [`--canvas-${k}-on-light`, DARK_INK[k]],
    [`--canvas-${k}-on-dark`, LIGHT_INK[k]],
  ]),
);
