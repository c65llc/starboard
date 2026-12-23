// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";

import {
  addMove,
  addPlace,
  canInsert,
  insertPlace,
  isUnknown,
  linkOffers,
  linkRegion,
  momentStop,
  newMoment,
  orderPlaces,
  placeAt,
  regionChoices,
  regionTitle,
  removeMove,
  removePlace,
  replaceStop,
  screenStop,
  setMove,
  shiftMove,
  stopKey,
  titleOf,
} from "../../src/flows/path.ts";
import { byId, path, present, region, screen, written } from "./flow-fixture.ts";

const screens = byId(
  screen("home", "Home", { join: "join", plan: "plan" }, { states: ["empty"] }),
  screen("join", "Join a trip", { done: "trip" }),
  screen("plan", "Plan"),
  screen("trip", "Trip"),
);
const join = path(["@home", "#join -> @join"], ["@join", "#done -> @trip", '-> "No such code" when "the code is wrong"'], ["@trip"], ['"No such code"', "-> @join"]);

describe("stops", () => {
  it("has one key for each place: a screen, a screen in a state, a moment", () => {
    expect([screenStop("a.b"), screenStop("a.b", "empty"), momentStop("Mail arrives")].map(stopKey)).toEqual(["@a.b", "@a.b~empty", '"Mail arrives"']);
  });

  it("calls a stop by its screen's title, its words, or an unregistered screen's id", () => {
    expect([screenStop("join"), momentStop("Mail"), screenStop("gone")].map((s) => titleOf(s, screens))).toEqual(["Join a trip", "Mail", "gone"]);
  });

  it("knows an unregistered screen and an undeclared state, and never doubts a moment", () => {
    expect([screenStop("home"), screenStop("home", "empty"), screenStop("home", "full"), screenStop("gone"), momentStop("x")].map((s) => isUnknown(s, screens))).toEqual([false, false, true, true, false]);
  });
});

describe("adding", () => {
  it("adds a place once", () => {
    const next = addPlace(join, screenStop("plan"));
    expect(written(next).at(-1)).toEqual(["@plan"]);
    expect(addPlace(next, screenStop("plan"))).toBe(next);
  });

  it("adds a move, and the place it leads to when that is new", () => {
    expect(written(addMove(path(["@home"]), "@home", screenStop("plan"), "plan"))).toEqual([["@home", "#plan -> @plan"], ["@plan"]]);
    expect(addMove(join, "@nowhere", screenStop("plan"))).toBe(join);
  });

  it("names the region the registry says leads there, if any", () => {
    expect(linkRegion(screens, screenStop("home"), screenStop("plan"))).toBe("plan");
    expect(linkRegion(screens, screenStop("plan"), screenStop("home"))).toBe("");
    expect(linkRegion(screens, momentStop("x"), screenStop("home"))).toBe("");
  });

  it("offers the links the flow does not follow yet", () => {
    expect(linkOffers(present(join.places[0]), screens)).toEqual([{ region: "plan", to: "plan" }]);
    expect(linkOffers(present(join.places[1]), screens)).toEqual([]);
  });

  it("finds words for a new moment that no place has", () => {
    const one = addPlace(join, newMoment(join));
    expect(newMoment(join).moment).toBe("Something happens");
    expect(newMoment(one).moment).toBe("Something happens 2");
  });
});

describe("changing moves", () => {
  it("changes one move's fields, and adds the place it is sent to", () => {
    const next = setMove(join, { key: "@home", move: 0 }, { region: "plan", to: screenStop("plan"), when: "it is new" });
    expect(written(next)[0]).toEqual(["@home", '#plan -> @plan when "it is new"']);
    expect(placeAt(next, "@plan")).toBeDefined();
  });

  it("takes only the stop from a place it is sent to: core refuses a move with a place's moves", () => {
    expect(setMove(join, { key: "@home", move: 0 }, { to: present(join.places[2]) }).places[0]?.moves[0]?.to).toEqual({ screen: "trip", state: "", moment: "" });
  });

  it("removes one move and keeps the place it led to", () => {
    expect(written(removeMove(join, { key: "@home", move: 0 }))).toEqual([["@home"], ...written(join).slice(1)]);
  });

  it("moves a move up and down its place, and no further than its ends", () => {
    const at = { key: "@join", move: 1 };
    expect(written(shiftMove(join, at, -1))[1]).toEqual(["@join", '-> "No such code" when "the code is wrong"', "#done -> @trip"]);
    expect(shiftMove(join, at, 1)).toBe(join);
    expect(shiftMove(join, { key: "@home", move: 0 }, -1)).toBe(join);
  });
});

describe("removing a place", () => {
  it("joins what led to it to where it led, when it led to one place", () => {
    expect(written(removePlace(path(["@home", '#join -> @join when "asked"'], ["@join", "#done -> @trip"], ["@trip"]), "@join"))).toEqual([["@home", '#join -> @trip when "asked"'], ["@trip"]]);
  });

  it("drops the moves to it when it led to several, or to none", () => {
    expect(written(removePlace(join, "@join"))[0]).toEqual(["@home"]);
    expect(written(removePlace(join, "@trip"))[1]).toEqual(["@join", '-> "No such code" when "the code is wrong"']);
  });

  it("does not make a place lead to itself, or twice to one place", () => {
    expect(written(removePlace(join, '"No such code"'))).toEqual([["@home", "#join -> @join"], ["@join", "#done -> @trip"], ["@trip"]]);
    expect(written(removePlace(path(["@a", "-> @b", "-> @c"], ["@b", "-> @c"], ["@c"]), "@b"))).toEqual([["@a", "-> @c"], ["@c"]]);
    expect(written(removePlace(path(["@a", "-> @b"], ["@b", "-> @b"]), "@b"))).toEqual([["@a"]]);
  });

  it("changes nothing for a place the path does not have", () => expect(removePlace(join, "@gone")).toBe(join));
});

describe("putting a place into a move", () => {
  const at = { key: "@home", move: 0 };

  it("leads to it, and from it on to where the move led, by the link the registry has", () => {
    expect(written(insertPlace(path(["@plan", "-> @trip"], ["@trip"]), { key: "@plan", move: 0 }, screenStop("join"), screens))).toEqual([["@plan", "-> @join"], ["@trip"], ["@join", "#done -> @trip"]]);
  });

  it("adds no second move on when the place already goes there", () => {
    const before = path(["@a", "-> @b"], ["@b"], ["@c", "-> @b"]);
    expect(written(insertPlace(before, { key: "@a", move: 0 }, screenStop("c"), screens))).toEqual([["@a", "-> @c"], ["@b"], ["@c", "-> @b"]]);
  });

  it("refuses either end of the move, and a move that is not there", () => {
    expect(canInsert(join, at, screenStop("home"))).toBe(false);
    expect(canInsert(join, at, screenStop("join"))).toBe(false);
    expect(canInsert(join, { key: "@home", move: 4 }, screenStop("plan"))).toBe(false);
    expect(insertPlace(join, at, screenStop("join"), screens)).toBe(join);
  });
});

describe("order and names", () => {
  it("puts the places a column holds in a new order, and the moves to them, leaving the rest", () => {
    const next = orderPlaces(join, ['"No such code"', "@trip"]);
    expect(written(next).map(([at]) => at)).toEqual(["@home", "@join", '"No such code"', "@trip"]);
    expect(written(next)[1]).toEqual(["@join", '-> "No such code" when "the code is wrong"', "#done -> @trip"]);
  });

  it("makes a place another one wherever it is named, unless the path has that one", () => {
    expect(written(replaceStop(join, '"No such code"', momentStop("Wrong code"))).slice(1)).toEqual([["@join", "#done -> @trip", '-> "Wrong code" when "the code is wrong"'], ["@trip"], ['"Wrong code"', "-> @join"]]);
    expect(replaceStop(join, "@home", screenStop("trip"))).toBe(join);
  });

  it("calls a region by its label, with its name where two share one", () => {
    const labelled = byId(screen("s", "S", {}, { layout: [region("ok", "Save"), region("list", "", [region("also", "Save"), region("no", "Cancel")])] }));
    expect(regionChoices({ screen: "s" }, labelled).map((r) => r.label)).toEqual(["Save (ok)", "list", "Save (also)", "Cancel"]);
    expect(["no", "list", "gone"].map((name) => regionTitle({ screen: "s" }, name, labelled))).toEqual(["Cancel", "list", "gone"]);
    expect(regionChoices({ screen: "x" }, labelled)).toEqual([]);
  });
});
