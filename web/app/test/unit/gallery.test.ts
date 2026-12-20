// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The gallery's rows (Review Focus 3): one per configured area, in config
// order, then one for every screen whose area is none or one the config
// lacks, so no screen is ever dropped; the Screens list's filter narrows them.

import type { Model, Screen } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { galleryRows, isTallDrawing } from "../../src/gallery/rows.ts";

function screen(id: string, area: string, status: Record<string, string> = { ios: "shipped" }): Screen {
  return {
    id,
    title: id,
    area,
    purpose: "",
    presentation: "push",
    status,
    platforms: Object.keys(status),
    formFactors: ["phone"],
    states: [],
    layout: [],
    layouts: {},
    edges: [],
    files: {},
    line: 1,
  };
}

function model(screens: Screen[], areas: string[]): Model {
  return {
    screens,
    flows: [],
    areas,
    idPattern: "",
    refPattern: "",
    flowIdPattern: "",
    flowKeys: [],
    kinds: [],
    presentations: [],
    widgets: [],
    styleRoles: [],
    kindInfo: [],
  };
}

const ids = (rows: ReturnType<typeof galleryRows>) => rows.map((r) => [r.area, r.named, r.screens.map((s) => s.id)]);

describe("galleryRows", () => {
  const m = model(
    [
      screen("trip.timeline", "trip"),
      screen("auth.sign-in", "auth"),
      screen("loose.one", ""),
      screen("trip.map", "trip", { ios: "proposed" }),
      screen("odd.one", "nowhere"),
      screen("auth.sign-up", "auth", { ios: "shipped", web: "proposed" }),
    ],
    ["auth", "home", "trip"],
  );

  it("follows the config's areas, keeps registry order inside a row, and skips an area with no screens", () => {
    expect(ids(galleryRows(m, "")).slice(0, 2)).toEqual([
      ["auth", true, ["auth.sign-in", "auth.sign-up"]],
      ["trip", true, ["trip.timeline", "trip.map"]],
    ]);
  });

  it("puts screens with no area, or an area the config lacks, in one last row, unnamed", () => {
    const rows = galleryRows(m, "");
    expect(rows).toHaveLength(3);
    expect(ids(rows)[2]).toEqual(["", false, ["loose.one", "odd.one"]]);
    expect(rows.flatMap((r) => r.screens)).toHaveLength(m.screens.length);
  });

  it("keeps only proposed screens for status:proposed", () => {
    expect(ids(galleryRows(m, "status:proposed"))).toEqual([
      ["auth", true, ["auth.sign-up"]],
      ["trip", true, ["trip.map"]],
    ]);
  });

  it("keeps every screen for an empty query, and none when nothing matches", () => {
    expect(galleryRows(m, "  ").flatMap((r) => r.screens)).toHaveLength(6);
    expect(galleryRows(m, "zzz")).toEqual([]);
  });
});

describe("isTallDrawing", () => {
  it("should call a phone-shaped wireframe tall and a wide or square one not", () => {
    expect(isTallDrawing('<svg viewBox="0 0 390 844">')).toBe(true);
    expect(isTallDrawing('<svg viewBox="0 0 1280 800">')).toBe(false);
    expect(isTallDrawing('<svg viewBox="0 0 300 400">')).toBe(false);
  });

  it("should not call a drawing with no readable viewBox tall", () => {
    expect(isTallDrawing("<svg>")).toBe(false);
    expect(isTallDrawing('<svg viewBox="0 0 0 0">')).toBe(false);
  });
});
