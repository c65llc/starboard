// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Region, Screen } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { findRefs, leadingRef, refContext, refOptions, refSyntax, regionNames, uniqueRefs, wholeRef } from "../../src/flows/refs.ts";
import { REF_PATTERN, syntax } from "./ref-pattern.ts";

describe("the pattern", () => {
  it("is core's, compiled as given and global, never restated", () => {
    expect(syntax.pattern).toBe(REF_PATTERN);
    expect(syntax.all.source).toBe(new RegExp(REF_PATTERN).source);
    expect(syntax.all.flags).toBe("g");
  });
});

describe("wholeRef", () => {
  it("finds the references findRefs does, each as one group without its @", () => {
    const text = "Tap @trip.timeline#add-activity, then @cart.main~empty; not me@example.com";
    expect([...text.matchAll(wholeRef(syntax))].map((m) => m[1])).toEqual(["trip.timeline#add-activity", "cart.main~empty"]);
    expect([...text.matchAll(wholeRef(syntax))].map((m) => `@${m[1]}`)).toEqual(findRefs(text, syntax).map((r) => r.text));
    expect([..."@a.b".matchAll(wholeRef(refSyntax("")))]).toEqual([]);
  });
});

describe("refOptions", () => {
  const region = (name: string) => ({ name, label: "", children: [] }) as unknown as Region;
  const screen = (id: string, title: string, names: string[]) => ({ id, title, layout: names.map(region), layouts: {} }) as unknown as Screen;
  const screens = [screen("trip.timeline", "Timeline", ["days", "add-activity"]), screen("activity.add", "Add activity", ["place"])];

  it("offers the screens whose ID or title has what was typed in it", () => {
    expect(refOptions(screens, "")).toEqual(["trip.timeline", "activity.add"]);
    expect(refOptions(screens, "timel")).toEqual(["trip.timeline"]);
    expect(refOptions(screens, "Add act")).toEqual(["activity.add"]);
    expect(refOptions(screens, "nowhere")).toEqual([]);
  });

  it("offers a screen's regions after its #, as whole references", () => {
    expect(refOptions(screens, "trip.timeline#")).toEqual(["trip.timeline#days", "trip.timeline#add-activity"]);
    expect(refOptions(screens, "trip.timeline#act")).toEqual(["trip.timeline#add-activity"]);
    expect(refOptions(screens, "no.screen#a")).toEqual([]);
  });
});

describe("findRefs", () => {
  it("finds @screen and @screen#region as core's RefPattern does, with offsets", () => {
    const text = "1. Tap @trip.timeline#add-activity, then @activity.add.\nMail me@example.com or @@x.y or a.@b.c";
    expect(findRefs(text, syntax)).toEqual([
      { screen: "trip.timeline", region: "add-activity", state: "", text: "@trip.timeline#add-activity", from: 7, to: 34 },
      { screen: "activity.add", region: "", state: "", text: "@activity.add", from: 41, to: 54 },
    ]);
  });

  it("reads a screen state after ~, alone or after a region", () => {
    expect(findRefs("Open @cart.main~empty, then @cart.main#checkout~filled.", syntax)).toEqual([
      { screen: "cart.main", region: "", state: "empty", text: "@cart.main~empty", from: 5, to: 21 },
      { screen: "cart.main", region: "checkout", state: "filled", text: "@cart.main#checkout~filled", from: 28, to: 54 },
    ]);
  });

  it("needs a dotted screen ID", () => {
    expect(findRefs("@home and @Trip.x", syntax)).toEqual([]);
  });

  it("uniqueRefs keeps the first of each, in order", () => {
    expect(uniqueRefs("@a.b @c.d#e @a.b @c.d#e @c.d", syntax).map((r) => r.text)).toEqual(["@a.b", "@c.d#e", "@c.d"]);
  });
});

describe("refContext", () => {
  it("offers screens after @, from the character after it", () => {
    expect(refContext("1. Tap @", 10, syntax)).toEqual({ kind: "screen", from: 18, typed: "" });
    expect(refContext("Tap @trip.ti", 0, syntax)).toEqual({ kind: "screen", from: 5, typed: "trip.ti" });
    expect(refContext("@trip", 0, syntax)).toEqual({ kind: "screen", from: 1, typed: "trip" });
  });

  it("offers regions after a screen and #", () => {
    expect(refContext("Tap @trip.timeline#add", 0, syntax)).toEqual({ kind: "region", screen: "trip.timeline", from: 19, typed: "add" });
    expect(refContext("Tap @trip.timeline#", 3, syntax)).toEqual({ kind: "region", screen: "trip.timeline", from: 22, typed: "" });
  });

  it("offers nothing inside an e-mail address, a word or after a finished ref", () => {
    expect(refContext("me@exam", 0, syntax)).toBeNull();
    expect(refContext("Tap @trip.timeline ", 0, syntax)).toBeNull();
    expect(refContext("no at sign", 0, syntax)).toBeNull();
    expect(refContext("@trip.x#a#", 0, syntax)).toBeNull();
  });

  it("offers no region once a state is being typed", () => {
    expect(refContext("Tap @cart.main#checkout~f", 0, syntax)).toBeNull();
    expect(refContext("Tap @cart.main#checkout~", 0, syntax)).toBeNull();
    expect(refContext("Tap @cart.main~e", 0, syntax)).toBeNull();
  });
});

describe("leadingRef", () => {
  it("is the reference a message starts with", () => {
    expect(leadingRef("@x.y#nope: x.y has no region nope", syntax)).toBe("@x.y#nope");
    expect(leadingRef("@x.y is not a registered screen", syntax)).toBe("@x.y");
    expect(leadingRef("step has no reference @x.y", syntax)).toBeNull();
  });
});

const region = (name: string, more: Partial<Region> = {}): Region => ({
  name,
  kind: "text",
  label: "",
  to: "",
  requires: "",
  status: "",
  platformNote: "",
  width: "",
  style: {},
  widget: "",
  inWidget: "",
  set: {},
  children: [],
  item: null,
  empty: null,
  items: [],
  path: "",
  line: 0,
  ...more,
});

describe("regionNames", () => {
  it("lists every named region of every layout once, nested ones too, in order", () => {
    const screen = {
      layout: [region("header"), region("list", { item: region("row", { children: [region("title")] }) }), region("")],
      layouts: { tablet: [region("header"), region("sidebar")] },
    } as unknown as Screen;
    expect(regionNames(screen)).toEqual(["header", "list", "row", "title", "sidebar"]);
  });
});
