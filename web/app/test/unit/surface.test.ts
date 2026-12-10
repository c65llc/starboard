// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The two-tone indicators of the canvas (rulings 8, L and M): the set with
// the higher contrast is the inner ring, the other the outer, and over any
// surface at least one of the two rings holds 3:1.

import { describe, expect, it } from "vitest";

import { DARK_INK, inkVars, KINDS, LIGHT_INK } from "../../src/screens/inks.ts";
import { composite, contrast, isDark, luminance, ring, weakest, cssHex } from "../../src/screens/surface.ts";

/** Every grey from #000 to #fff in steps of 0x11, and a saturated brand blue. */
const SURFACES = [...Array.from({ length: 16 }, (_, i) => `#${(i * 17).toString(16).padStart(2, "0").repeat(3)}`), "#ffffff", "#3b82f6"];

describe("surface", () => {
  it("is the WCAG relative luminance", () => {
    expect(luminance("#ffffff")).toBeCloseTo(1, 5);
    expect(luminance("#000000")).toBeCloseTo(0, 5);
    expect(luminance("#fcfcfc")).toBeCloseTo(0.9734, 3);
    expect(luminance("#121212")).toBeCloseTo(0.006, 3);
  });

  it("ignores the alpha of #RRGGBBAA and reads anything else as white", () => {
    expect(luminance("#12121280")).toBeCloseTo(luminance("#121212"), 6);
    expect(luminance("oklch(0.2 0 0)")).toBe(1);
    expect(luminance("")).toBe(1);
  });

  it("makes the light ink the inner ring on dark surfaces and the dark ink on light ones", () => {
    expect(isDark("#ffffff")).toBe(false);
    expect(isDark("#fcfcfc")).toBe(false);
    expect(isDark("#000000")).toBe(true);
    expect(isDark("#121212")).toBe(true);
  });

  it("composites a #RRGGBBAA surface over the chrome, and leaves an opaque one as it is", () => {
    expect(composite("#000000", "#ffffff")).toBe("#000000");
    expect(composite("#000000ff", "#ffffff")).toBe("#000000");
    expect(composite("#00000000", "#f6f6f3")).toBe("#f6f6f3");
    expect(composite("#00000080", "#ffffff")).toBe("#7f7f7f");
    expect(composite("#ff000080", "#111418")).toBe("#880a0c");
    expect(composite("not a colour", "#111418")).toBe("not a colour");
  });

  it("judges a translucent surface by what shows: over the chrome it is drawn on", () => {
    // Near-black at 10% over the light chrome is a light surface, over the dark chrome a dark one.
    expect(isDark("#1212121a", "#f6f6f3")).toBe(false);
    expect(isDark("#1212121a", "#111418")).toBe(true);
    // White at 10% over the dark chrome is still dark; opaque white is light over either.
    expect(isDark("#ffffff1a", "#111418")).toBe(true);
    expect(isDark("#ffffff", "#111418")).toBe(false);
    // With no chrome given, the chrome is white, the neutral surface.
    expect(isDark("#1212121a")).toBe(false);
    expect(isDark("#12121200")).toBe(false);
  });

  it("puts the stronger set inside, the other outside", () => {
    for (const hex of SURFACES) {
      const [inner, outer] = isDark(hex) ? [LIGHT_INK, DARK_INK] : [DARK_INK, LIGHT_INK];
      expect(weakest(inner, hex), hex).toBeGreaterThanOrEqual(weakest(outer, hex));
    }
  });

  it("holds 3:1 in at least one of the two rings of every indicator, on every surface", () => {
    for (const hex of SURFACES) {
      for (const kind of KINDS) expect(ring(kind, hex), `${kind} on ${hex}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps a margin over 3:1 on every grey, the worst case of the guarantee (the #51 design pass)", () => {
    for (let g = 0; g < 256; g++) {
      const hex = `#${g.toString(16).padStart(2, "0").repeat(3)}`;
      for (const kind of KINDS) expect(ring(kind, hex), `${kind} on ${hex}`).toBeGreaterThanOrEqual(3.2);
    }
    for (const hex of ["#777777", "#3b82f6", "#e11d48", "#16a34a", "#f59e0b", "#7c3aed"]) {
      for (const kind of KINDS) expect(ring(kind, hex), `${kind} on ${hex}`).toBeGreaterThanOrEqual(3.2);
    }
  });

  it("holds 3:1 in the inner ring itself on the surfaces of the two themes", () => {
    for (const hex of ["#ffffff", "#fcfcfc", "#121212", "#000000"]) {
      const inner = isDark(hex) ? LIGHT_INK : DARK_INK;
      expect(weakest(inner, hex), hex).toBeGreaterThanOrEqual(3);
    }
  });

  it("writes each ink once, as the custom properties canvas.css reads", () => {
    for (const kind of KINDS) {
      expect(inkVars[`--canvas-${kind}-on-light`]).toBe(DARK_INK[kind]);
      expect(inkVars[`--canvas-${kind}-on-dark`]).toBe(LIGHT_INK[kind]);
      expect(contrast(DARK_INK[kind], "#ffffff")).toBeGreaterThanOrEqual(4.5);
    }
    expect(Object.keys(inkVars)).toHaveLength(6);
  });
});

describe("cssHex", () => {
  it("reads the chrome's oklch greys as #rrggbb", () => {
    expect(cssHex("oklch(100% 0 0)")).toBe("#ffffff");
    expect(cssHex("oklch(0% 0 0)")).toBe("#000000");
    // bg-canvas: #ebebeb in the proposal, written as OKLCH by Airframe.
    expect(cssHex(" oklch(94.01% 0 0) ")).toBe("#ebebeb");
  });

  it("converts a hue, and keeps a hex as it is", () => {
    expect(cssHex("oklch(55.82% 0.2046 29.78)")).toBe("#d1291b");
    expect(cssHex("#ABCDEF")).toBe("#abcdef");
  });

  it("falls back on anything else", () => {
    expect(cssHex("")).toBe("#ffffff");
    expect(cssHex("oklch(0% 0 0 / 0.5)", "#123456")).toBe("#123456");
    expect(cssHex("var(--x)")).toBe("#ffffff");
  });
});
