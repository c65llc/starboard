// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The chrome's contrast, from the token contract Airframe builds for the
// app (design-system/generated/tokens.json, web/app/airframe.yaml), in
// light and dark: text labels hold 4.5:1 on every chrome surface, a
// selected row's label too (its translucent fill composited over the
// sidebar, which Airframe's invariants cannot stack), and the app map's
// idle edges and proposed outlines (WCAG 1.4.11) and the status glyphs 3:1.
// The chrome has no hue but the status glyphs' (@ruling:chrome-no-accent).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { contrast, cssHex } from "../../src/screens/surface.ts";

interface Colour {
  colorSpace: string;
  components: [number, number, number];
  alpha?: number;
}
interface Token {
  type: string;
  value: unknown;
  modes?: Record<string, unknown>;
}

const contract = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../design-system/generated/tokens.json"), "utf8"),
) as { tokens: Record<string, Token> };

type Appearance = "light" | "dark";

/** colour is a token's colour in an appearance. */
function colour(name: string, appearance: Appearance): Colour {
  const t = contract.tokens[name];
  if (!t || t.type !== "color") throw new Error(`${name} is not a colour token`);
  const v = (appearance === "dark" ? (t.modes?.["appearance:dark"] ?? t.value) : t.value) as Colour;
  if (v.colorSpace !== "oklch") throw new Error(`${name} is not OKLCH`);
  return v;
}

/** opaque is a colour as #rrggbb, composited over under (itself #rrggbb) when translucent. */
function opaque(c: Colour, under = "#ffffff"): string {
  const [l, ch, h] = c.components;
  const hex = cssHex(`oklch(${l * 100}% ${ch} ${h})`);
  const a = c.alpha ?? 1;
  if (a === 1) return hex;
  const mix = (i: number) =>
    Math.round(parseInt(hex.slice(i, i + 2), 16) * a + parseInt(under.slice(i, i + 2), 16) * (1 - a))
      .toString(16)
      .padStart(2, "0");
  return `#${mix(1)}${mix(3)}${mix(5)}`;
}

/** on is fg's contrast against the stack of backgrounds, bottom first, in an appearance. */
function on(fg: string, stack: string[], appearance: Appearance): number {
  let under = "#ffffff";
  for (const bg of stack) under = opaque(colour(bg, appearance), under);
  return contrast(opaque(colour(fg, appearance), under), under);
}

const APPEARANCES: Appearance[] = ["light", "dark"];
const SURFACES = [["bg-window"], ["bg-sidebar"], ["bg-toolbar"], ["bg-control"], ["bg-sidebar", "fill-selected"], ["bg-window", "fill-selected"], ["bg-sidebar", "fill-hover"]];

describe("chrome contrast", () => {
  for (const appearance of APPEARANCES) {
    for (const stack of SURFACES) {
      for (const fg of ["label-primary", "label-secondary"]) {
        it(`${appearance}: ${fg} on ${stack.join(" + ")} is at least 4.5:1`, () => {
          expect(on(fg, stack, appearance)).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
    it(`${appearance}: the primary button's label is at least 4.5:1 on the neutral accent`, () => {
      expect(on("on-accent", ["accent"], appearance)).toBeGreaterThanOrEqual(4.5);
    });
    for (const fg of ["color-edge-idle", "color-proposed", "status-error", "status-warn"]) {
      for (const bg of ["bg-window", "bg-canvas"]) {
        it(`${appearance}: ${fg} is at least 3:1 against ${bg}`, () => {
          expect(on(fg, [bg], appearance)).toBeGreaterThanOrEqual(3);
        });
      }
    }
  }

  it("reads OKLCH greys as the proposal's hex", () => {
    expect(opaque(colour("bg-sidebar", "light"))).toBe("#f4f4f4");
    expect(opaque(colour("bg-window", "dark"))).toBe("#1e1e1e");
  });

  it("keeps structural chrome achromatic outside the shared status, glyph and canvas focus roles", () => {
    // The app-design chrome-no-hue invariant allows these small glyphs and
    // focus indicators. Continue checking every other color in both modes.
    const glyphAndFocus = new Set([
      "airframe-glyph", "gantry-glyph", "starboard-glyph",
      "suite-glyph-airframe", "suite-glyph-gantry", "suite-glyph-starboard",
      "focus-canvas", "canvas-focus",
    ]);
    for (const [name, t] of Object.entries(contract.tokens)) {
      const status = /^(?:status-|suite-status-|red-|orange-|amber-)/.test(name)
        || /^(?:pass|warning|failure)-(?:glyph|text)$/.test(name);
      if (t.type !== "color" || status || glyphAndFocus.has(name)) continue;
      for (const appearance of APPEARANCES) expect(colour(name, appearance).components[1], `${name} (${appearance})`).toBeLessThan(0.02);
    }
  });
});
