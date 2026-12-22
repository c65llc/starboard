// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";

import { closeIds, titleFrom } from "../../src/screens/naming.ts";

describe("closeIds", () => {
  const ids = ["trip.timeline", "trip.map", "trip.info", "activity.add", "home.trips", "sharing.roster"];

  it("offers what was mistyped, then what holds the text typed, three at most", () => {
    expect(closeIds("trip.timelne", ids)).toEqual(["trip.timeline"]);
    expect(closeIds("trip.mpa", ids)).toEqual(["trip.map"]);
    expect(closeIds("Trip", ids)).toEqual(["home.trips", "trip.info", "trip.map"]);
    expect(closeIds("roster", ids)).toEqual(["sharing.roster"]);
  });

  it("offers nothing for an unrelated or empty ID", () => {
    expect(closeIds("settings.billing", ids)).toEqual([]);
    expect(closeIds(" ", ids)).toEqual([]);
  });
});

it("titles a screen from the last part of its ID", () => {
  expect(titleFrom("trip.new-stop")).toBe("New stop");
  expect(titleFrom("welcome")).toBe("Welcome");
});
