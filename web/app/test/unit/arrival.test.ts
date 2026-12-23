// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Model } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { arrivalFor, recordOf } from "../../src/arrival.ts";
import type { Route } from "../../src/router.ts";

const model = { screens: [{ id: "plants.list" }], flows: [{ id: "water" }], widgets: [{ id: "row" }] } as unknown as Model;
const gallery = { name: "gallery" };

describe("where opening a project lands", () => {
  it.each<Route>([
    { name: "screens", screen: "plants.list" },
    { name: "play", screen: "plants.list" },
    { name: "map", screen: "plants.list", steps: 1 },
    { name: "map" },
    { name: "flows" },
    { name: "flowWalk", flow: "water", step: 2 },
    { name: "widgets", widget: "row" },
  ])("keeps a link to $name the project has", (route) => {
    expect(arrivalFor(route, model)).toEqual({ to: route });
  });

  it.each<[Route, string]>([
    [{ name: "screens", screen: "a.gone" }, "the screen a.gone"],
    [{ name: "flowEdit", flow: "gone" }, "the flow gone"],
    [{ name: "widgets", widget: "gone" }, "the widget gone"],
  ])("goes to the gallery and says so when the project lacks %j", (route, what) => {
    expect(recordOf(route)).toBe(what);
    expect(arrivalFor(route, model)).toEqual({ to: gallery, notice: `This project does not have ${what}, so this is its gallery.` });
  });

  it("goes to the gallery when the address names nothing", () => {
    expect(arrivalFor({ name: "open" }, model)).toEqual({ to: gallery });
    expect(arrivalFor({ name: "notFound" }, model)).toEqual({ to: gallery });
  });

  it("keeps the link in a project that cannot be read, whose view says why", () => {
    const route: Route = { name: "screens", screen: "plants.list" };
    expect(arrivalFor(route, null)).toEqual({ to: route });
  });
});
