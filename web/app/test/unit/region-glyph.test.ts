// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The library's region glyphs (src/components/RegionGlyph.tsx): every kind
// the library offers has a drawing of its own, so no row shows a blank
// frame where its thumbnail should be.

import type { Region } from "@c65llc/starboard-core";
import type { JSX } from "preact";
import { describe, expect, it } from "vitest";

import { glyphShapes } from "../../src/components/RegionGlyph.tsx";
import { KIND_GROUPS, librarySections } from "../../src/screens/library.ts";

const KINDS = KIND_GROUPS.flatMap((g) => g.kinds.map(([k]) => k));

/** previews is each kind as the library previews it, by kind. */
const previews = new Map(
  (librarySections({ kinds: KINDS, widgets: [] })[1]?.groups ?? []).flatMap((g) => g.items.map((i) => [i.place.kind, i.preview] as const)),
);

/** drawing is a glyph's shapes as text, to compare two glyphs by. */
const drawing = (r: Region) => glyphShapes(r).map((el: JSX.Element) => `${String(el.type)} ${JSON.stringify(el.props)}`).join("\n");

const region = (kind: string, children: Region[] = []): Region => ({ ...(previews.get("column") as Region), kind, children });

describe("glyphShapes", () => {
  it("previews every kind the library offers", () => {
    expect([...previews.keys()].sort()).toEqual([...KINDS].sort());
  });

  // A kind with no drawing of its own falls through to a plain frame: the blank thumbnail this guards against.
  const blank = drawing(region("not-a-kind"));

  it.each(KINDS)("draws %s as more than a blank frame", (kind) => {
    expect(glyphShapes(previews.get(kind) as Region).length).toBeGreaterThan(0);
    expect(drawing(previews.get(kind) as Region)).not.toBe(blank);
  });

  it("draws no two kinds alike", () => {
    const seen = new Map<string, string>();
    for (const kind of KINDS) {
      const d = drawing(previews.get(kind) as Region);
      expect(seen.get(d), `${kind} is drawn as ${seen.get(d)} is`).toBeUndefined();
      seen.set(d, kind);
    }
  });

  it("keeps every shape inside the glyph's box", () => {
    for (const kind of KINDS) {
      for (const el of glyphShapes(previews.get(kind) as Region)) {
        const p = el.props as { x: number; y: number; width: number; height: number };
        if (el.type !== "rect") continue;
        expect(p.x, kind).toBeGreaterThanOrEqual(0.99);
        expect(p.y, kind).toBeGreaterThanOrEqual(0.99);
        expect(p.x + p.width, kind).toBeLessThanOrEqual(47.01);
        expect(p.y + p.height, kind).toBeLessThanOrEqual(31.01);
      }
    }
  });

  it("lays a split's and a carousel's children side by side, and a column's stacked", () => {
    const xs = (r: Region) => new Set(glyphShapes(r).filter((el) => el.type === "rect").map((el) => (el.props as { x: number }).x));
    const two = [region("text"), region("text")];
    expect(xs(region("split", two)).size).toBeGreaterThan(1);
    expect(xs(region("carousel", two)).size).toBeGreaterThan(1);
    expect(xs(region("column", two)).size).toBe(1);
  });
});
