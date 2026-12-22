// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";

import { hrefFor, parseRoute } from "../../src/router.ts";
import type { Route } from "../../src/router.ts";

describe("parseRoute", () => {
  it.each<[string, Route]>([
    ["", { name: "open" }],
    ["#", { name: "open" }],
    ["#/", { name: "open" }],
    ["#/gallery", { name: "gallery" }],
    ["#/screens", { name: "screens" }],
    ["#/screens/trip.timeline", { name: "screens", screen: "trip.timeline" }],
    ["#/flows", { name: "flows" }],
    ["#/flows/add-activity/edit", { name: "flowEdit", flow: "add-activity" }],
    ["#/flows/add-activity/walk", { name: "flowWalk", flow: "add-activity" }],
    ["#/flows/add-activity", { name: "flowEdit", flow: "add-activity" }],
    ["#/flows/add-activity/walk/3", { name: "flowWalk", flow: "add-activity", step: 3 }],
    ["#/map", { name: "map" }],
    ["#/map/trip.timeline", { name: "map", screen: "trip.timeline" }],
    ["#/map/trip.timeline?steps=2", { name: "map", screen: "trip.timeline", steps: 2 }],
    ["#/map/trip.timeline?steps=0", { name: "map", screen: "trip.timeline", steps: 0 }],
    ["#/map/trip.timeline?steps=3", { name: "map", screen: "trip.timeline" }],
    ["#/map/trip.timeline?steps=x", { name: "map", screen: "trip.timeline" }],
    ["#/map/trip.timeline?steps=", { name: "map", screen: "trip.timeline" }],
    ["#/map?steps=1", { name: "map" }],
    ["#/screens/a%20b", { name: "screens", screen: "a b" }],
  ])("%s", (hash, route) => {
    expect(parseRoute(hash)).toEqual(route);
  });

  it("routes Play from a screen, and nothing else under play", () => {
    expect(parseRoute("#/play/trip.timeline")).toEqual({ name: "play", screen: "trip.timeline" });
    expect(hrefFor({ name: "play", screen: "a b" })).toBe("#/play/a%20b");
    for (const hash of ["#/play", "#/play/a/b", "#/play/a?steps=1"]) expect(parseRoute(hash)).toEqual({ name: "notFound" });
  });

  it("routes a widget definition without inventing a screen or form factor", () => {
    expect(parseRoute("#/widgets/toolbar")).toEqual({ name: "widgets", widget: "toolbar" });
    expect(hrefFor({ name: "widgets", widget: "a b" })).toBe("#/widgets/a%20b");
    for (const hash of ["#/widgets", "#/widgets/a/b", "#/widgets/a?steps=1"]) expect(parseRoute(hash)).toEqual({ name: "notFound" });
  });

  it("an unknown or malformed route is not found", () => {
    expect(parseRoute("#/nope")).toEqual({ name: "notFound" });
    expect(parseRoute("#/flows/x/fly")).toEqual({ name: "notFound" });
    for (const bad of ["0", "-1", "1.5", "x", "01", "3/4"]) expect(parseRoute(`#/flows/x/walk/${bad}`)).toEqual({ name: "notFound" });
    expect(parseRoute("#/flows/x/edit/3")).toEqual({ name: "notFound" });
    expect(parseRoute("#/screens/a/b")).toEqual({ name: "notFound" });
    expect(parseRoute("#/screens/%E0%A4%A")).toEqual({ name: "notFound" });
    expect(parseRoute("#/map/a/b")).toEqual({ name: "notFound" });
    expect(parseRoute("#/screens?steps=1")).toEqual({ name: "notFound" });
  });
});

describe("hrefFor", () => {
  it("is the inverse of parseRoute", () => {
    const routes: Route[] = [
      { name: "open" },
      { name: "screens" },
      { name: "screens", screen: "trip.timeline" },
      { name: "flows" },
      { name: "flowEdit", flow: "add-activity" },
      { name: "flowWalk", flow: "add-activity" },
      { name: "flowWalk", flow: "add-activity", step: 2 },
      { name: "map" },
      { name: "gallery" },
    ];
    for (const r of routes) expect(parseRoute(hrefFor(r))).toEqual(r);
    expect(hrefFor({ name: "screens", screen: "a b" })).toBe("#/screens/a%20b");
  });

  it.each<[Route, string]>([
    [{ name: "map", screen: "trip.timeline", steps: 1 }, "#/map/trip.timeline?steps=1"],
    [{ name: "map", screen: "trip.timeline" }, "#/map/trip.timeline"],
    [{ name: "map" }, "#/map"],
  ])("writes the map route %j", (r, href) => {
    expect(hrefFor(r)).toBe(href);
  });

  it("lists the problems over any view, and keeps the view's own query", () => {
    for (const [route, href] of [
      [{ name: "gallery", problems: true }, "#/gallery?problems"],
      [{ name: "map", screen: "trip.timeline", steps: 1, problems: true }, "#/map/trip.timeline?steps=1&problems"],
    ] satisfies [Route, string][]) {
      expect(hrefFor(route)).toBe(href);
      expect(parseRoute(href)).toEqual(route);
    }
    expect(parseRoute("#/?problems")).toEqual({ name: "open" });
    expect(parseRoute("#/nowhere/x/y?problems").problems).toBeUndefined();
  });

  it("round-trips an ID with ? / # and a space", () => {
    for (const screen of ["a b", "a?b", "a/b", "a#b"]) {
      const r: Route = { name: "map", screen, steps: 2 };
      expect(parseRoute(hrefFor(r))).toEqual(r);
    }
  });
});
