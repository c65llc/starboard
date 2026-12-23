// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { readFileSync } from "node:fs";
import ELK from "elkjs/lib/elk.bundled.js";
import { beforeAll, describe, expect, it } from "vitest";

import { CARD_WIDTH, cardHeight, columnOrder, dotTop, layoutFlow, linePath, ROW_HEIGHT, startOf } from "../../src/flows/layout.ts";
import type { FlowLayout } from "../../src/flows/layout.ts";
import { path, present } from "./flow-fixture.ts";

const join = path(["@home", "#join -> @join"], ["@join", "#done -> @trip", '-> "No code"', "-> @home"], ["@trip"], ['"No code"', "-> @join"]);
let laid: FlowLayout;
beforeAll(async () => {
  laid = await layoutFlow(join, "home", new ELK());
});
const card = (key: string) => present(laid.cards.get(key), key);

describe("layoutFlow", () => {
  it("lays the flow out from its start, left to right, with no card over another", () => {
    expect(card("@home").x).toBeLessThan(card("@join").x);
    expect(card("@join").x).toBeLessThan(card("@trip").x);
    const cards = [...laid.cards.values()];
    for (const [i, a] of cards.entries()) {
      for (const b of cards.slice(i + 1)) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    }
  });

  it("starts each line at its move's dot, and has one for every move", () => {
    expect(laid.lines).toHaveLength(5);
    for (const line of laid.lines) {
      const from = card(line.key);
      const place = join.places.find((p) => (p.moment ? `"${p.moment}"` : `@${p.screen}`) === line.key);
      expect(present(line.points[0]).x).toBeCloseTo(from.x + CARD_WIDTH, 0);
      expect(present(line.points[0]).y).toBeCloseTo(from.y + dotTop(present(place), line.move), 0);
    }
  });

  it("starts at the entry, though nothing leads to another place", async () => {
    const turned = await layoutFlow(path(["@home", "-> @join"], ["@join", "-> @home"], ["@late", "-> @join"]), "home", new ELK());
    const left = Math.min(...[...turned.cards.values()].map((c) => c.x));
    expect(present(turned.cards.get("@home")).x).toBe(left);
  });

  it("starts at the first place on the entry screen, not where the flow comes back to it", async () => {
    const back = path(["@home~fresh", "-> @join"], ["@join", "-> @home~done"], ["@home~done"]);
    expect(startOf(back, "home")).toBe("@home~fresh");
    expect(startOf(back, "gone")).toBeUndefined();
    expect(startOf(back, "")).toBeUndefined();
    const turned = await layoutFlow(back, "home", new ELK());
    expect(present(turned.cards.get("@home~done")).x).toBeGreaterThan(present(turned.cards.get("@join")).x);
  });

  it("stacks a column in the order the path lists it", async () => {
    const turned = await layoutFlow(path(["@home", '-> "B"', "-> @a"], ['"B"'], ["@a"]), "home", new ELK());
    expect(present(turned.cards.get('"B"')).y).toBeLessThan(present(turned.cards.get("@a")).y);
  });

  it("lays out an empty path and a move to its own place", async () => {
    expect((await layoutFlow(path(), "", new ELK())).cards.size).toBe(0);
    expect((await layoutFlow(path(["@a", "-> @a"]), "a", new ELK())).lines).toHaveLength(1);
  });
});

it("orders a column by where a dragged card is held", () => {
  const [first, second] = [card("@trip"), card('"No code"')].sort((a, b) => a.y - b.y);
  const top = first === card("@trip") ? "@trip" : '"No code"';
  const order = columnOrder(laid, top, present(second).y + 1);
  expect(order).toHaveLength(2);
  expect(order[1]).toBe(top);
  expect(columnOrder(laid, "@gone", 0)).toEqual([]);
});

it("rounds a line's corners and keeps its ends", () => {
  const d = linePath([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 40 }]);
  expect(d).toMatch(/^M0 0/);
  expect(d).toMatch(/L50 40$/);
  expect(d).toContain("Q50 0");
});

it("has the heights the stylesheet gives a card", () => {
  const css = readFileSync(new URL("../../src/views/flows.css", import.meta.url), "utf8");
  const rule = (selector: string) => css.split(`\n${selector} {`).slice(1).map((rest) => rest.split("}")[0]).join("");
  expect(rule(".flow-card__row")).toContain(`height: ${ROW_HEIGHT}px`);
  expect(cardHeight(present(join.places[0])) - ROW_HEIGHT * 2).toBe(64);
  expect(rule(".flow-card__head")).toContain("height: 64px");
  expect(rule(".flow-card--moment .flow-card__head")).toContain("height: 48px");
});
