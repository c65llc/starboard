// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import type { Screen } from "@c65llc/starboard-core";
import { afterEach, describe, expect, it } from "vitest";

import { chosenState, stateOf } from "../../src/screens/editor.ts";

const screen = (id: string, states: string[]): Screen => ({
  id, title: id, area: "a", purpose: "", presentation: "root", status: {}, platforms: [], formFactors: ["phone"],
  states, layout: [], layouts: {}, edges: [], files: {}, line: 1,
});

afterEach(() => {
  chosenState.value = null;
});

describe("stateOf", () => {
  it("is the state chosen for the screen while it still declares it, else its first", () => {
    const cart = screen("shop.cart", ["empty", "filled"]);
    expect(stateOf(cart)).toBe("");
    chosenState.value = { screen: "shop.cart", state: "filled" };
    expect(stateOf(cart)).toBe("filled");
    expect(stateOf(screen("shop.home", ["empty", "filled"])), "another screen starts in its first").toBe("");
    expect(stateOf(screen("shop.cart", ["empty"])), "a state the screen no longer declares").toBe("");
  });
});
