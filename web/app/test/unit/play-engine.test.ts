// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Motion, Region, Screen } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { actionsOf, afterDelay, apply, easingOf, FrameMotion, keyframesOf, keyOf, matchesKey, motionInUse, movementOf, tokenName, transitionFor } from "../../src/play/engine.ts";
import type { Frame, Movement, PlayAction } from "../../src/play/engine.ts";

const region = (name: string, path: string, more: Partial<Region> = {}): Region => ({
  name, path, kind: "action", label: "", to: "", requires: "", status: "", platformNote: "", width: "", widget: "", inWidget: "",
  style: {}, set: {}, children: [], items: [], item: null, empty: null, line: 1, ...more,
});

const screen = (id: string, more: Partial<Screen> = {}): Screen => ({
  id, title: id, area: "a", purpose: "", presentation: "push", status: {}, platforms: [], formFactors: ["phone"],
  states: [], layout: [], layouts: {}, edges: [], files: {}, line: 1, ...more,
});

const cart = screen("shop.cart", {
  title: "Cart",
  states: ["empty", "filled"],
  layout: [
    region("hint", "layout[0]", { in: ["empty"], label: "Add something", on: [{ trigger: "tap", action: "set-state", state: "filled", line: 9 }] }),
    region("checkout", "layout[1]", { in: ["filled"], to: "shop.pay", transition: "@token:push" }),
    region("tabs", "layout[2]", {
      kind: "tabs",
      items: [{ label: "Home", to: "shop.home", requires: "", status: "", path: "layout[2].items[0]", line: 12, on: [{ trigger: "long-press", action: "open", to: "shop.menu", line: 13 }] }],
    }),
    region("list", "layout[3]", { kind: "list", item: region("", "layout[3].item", { kind: "card", in: ["filled"], label: "Item", to: "shop.item" }) }),
    region("box", "layout[4]", { kind: "column", in: ["filled"], children: [region("inner", "layout[4].children[0]", { on: [{ trigger: "key:escape", action: "back", line: 20 }] })] }),
  ],
  layouts: { "web-wide": [region("side", "layouts.web-wide[0]", { to: "shop.home" })] },
});
const screens = new Map([cart, screen("shop.pay", { presentation: "sheet", states: ["form", "paying"] }), screen("shop.home")].map((s) => [s.id, s]));

describe("actionsOf", () => {
  it("lists each to as a tap that navigates, then its on entries, in layout order, skipping what the state hides", () => {
    const empty = actionsOf(cart, "phone", "");
    expect(empty.map((a) => [a.source, a.trigger, a.action, a.to ?? a.state ?? ""])).toEqual([
      ["layout[0]", "tap", "set-state", "filled"],
      ["layout[2].items[0]", "tap", "navigate", "shop.home"],
      ["layout[2].items[0]", "long-press", "open", "shop.menu"],
    ]);
    expect(empty[0]?.label).toBe("Add something");
    expect(empty[1]?.region, "a nav item acts on its region's box").toBe("layout[2]");
    expect(empty[1]?.label).toBe("Home");

    const filled = actionsOf(cart, "phone", "filled");
    expect(filled.map((a) => a.source)).toEqual(["layout[1]", "layout[2].items[0]", "layout[2].items[0]", "layout[3].item", "layout[4].children[0]"]);
    expect(filled[0]).toEqual({ trigger: "tap", action: "navigate", to: "shop.pay", transition: "@token:push", source: "layout[1]", region: "layout[1]", label: "checkout" });
    expect(filled[3]?.label).toBe("Item");
    expect(filled[4]).toMatchObject({ trigger: "key:escape", action: "back" });
    expect(filled[4]).not.toHaveProperty("line");
  });

  it("reads the form factor's own layout when it has one", () => {
    expect(actionsOf(cart, "web-wide", "").map((a) => a.source)).toEqual(["layouts.web-wide[0]"]);
  });
});

const act = (action: string, more: Partial<PlayAction> = {}): PlayAction => ({ trigger: "tap", action, source: "layout[0]", region: "layout[0]", label: "X", ...more });

describe("apply", () => {
  const start: Frame[] = [{ screen: "shop.cart", state: "" }];
  it("pushes the screen navigate and open lead to, in the state they name when it has it", () => {
    expect(apply(start, act("navigate", { to: "shop.pay" }), screens)).toEqual({ stack: [...start, { screen: "shop.pay", state: "" }], from: start[0] });
    expect(apply(start, act("open", { to: "shop.pay", state: "paying" }), screens).stack.at(-1)).toEqual({ screen: "shop.pay", state: "paying" });
    expect(apply(start, act("open", { to: "shop.pay", state: "gone" }), screens).stack.at(-1)).toEqual({ screen: "shop.pay", state: "" });
    const nowhere = apply(start, act("navigate", { to: "no.where" }), screens);
    expect(nowhere).toEqual({ stack: start, from: null, note: "no.where is not a registered screen, so there is nowhere to go." });
  });

  it("pops on back and dismiss, but never past where Play started", () => {
    const two: Frame[] = [...start, { screen: "shop.pay", state: "" }];
    expect(apply(two, act("back"), screens)).toEqual({ stack: start, from: two[1] });
    expect(apply(two, act("dismiss"), screens).stack).toEqual(start);
    expect(apply(start, act("back"), screens).note).toBe("Nothing to go back to: this is where Play started.");
  });

  it("switches the state showing, and says when there is nothing to switch", () => {
    expect(apply(start, act("set-state", { state: "filled" }), screens)).toEqual({ stack: [{ screen: "shop.cart", state: "filled" }], from: start[0] });
    expect(apply(start, act("set-state", { state: "empty" }), screens).note).toBe("Already in empty.");
    expect(apply(start, act("set-state", { state: "gone" }), screens).note).toBe("shop.cart has no state gone.");
    expect(apply([{ screen: "no.where", state: "" }], act("set-state", { state: "x" }), screens).note).toBe("no.where has no state x.");
  });

  it("says what the actions Play does not draw would do", () => {
    expect(apply(start, act("reveal", { target: "help" }), screens)).toEqual({ stack: start, from: null, note: "Reveals help." });
    expect(apply(start, act("scroll-to", { target: "end" }), screens).note).toBe("Scrolls to end.");
    expect(apply(start, act("toggle"), screens).note).toBe("Toggles X.");
    expect(apply(start, act("reveal"), screens).note).toBe("Reveals a region.");
    expect(apply(start, act("scroll-to"), screens).note).toBe("Scrolls to a region.");
    expect(apply(start, act("fly"), screens).note).toBe("Play does not know the action fly.");
    expect(apply([], act("back"), screens).note).toBe("Nothing is showing.");
    expect(apply(start, act("navigate"), screens).note).toBe("That screen is not a registered screen, so there is nowhere to go.");
  });
});

describe("transitions", () => {
  const motion: Motion = {
    transitions: { push: { duration: 300, delay: 0, easing: [0.2, 0, 0, 1] }, "sheet-enter": { duration: 250, delay: 10, easing: [0, 0, 1, 1] } },
    defaults: { sheet: "sheet-enter", dialog: "missing" },
    durations: {},
    hasReduced: false,
    problems: [],
  };
  it("uses the action's token, else the presentation's default, else none", () => {
    expect(transitionFor(act("navigate", { transition: "@token:push" }), "sheet", motion)).toEqual(motion.transitions["push"]);
    expect(transitionFor(act("navigate"), "sheet", motion)).toEqual(motion.transitions["sheet-enter"]);
    expect(transitionFor(act("navigate"), "dialog", motion), "a default the design system lacks").toBeNull();
    expect(transitionFor(act("navigate"), "push", motion)).toBeNull();
    expect(transitionFor(act("navigate", { transition: "@token:push" }), "push", null)).toBeNull();
    expect(transitionFor(act("navigate", { transition: "push" }), "push", motion), "not a token reference").toBeNull();
  });

  it("names tokens and writes timing functions as CSS", () => {
    expect(tokenName("@token:sheet.enter-1")).toBe("sheet.enter-1");
    expect(tokenName("sheet")).toBe("");
    expect(tokenName(undefined)).toBe("");
    expect(easingOf({ duration: 1, delay: 0, easing: [0.2, 0, 0, 1] })).toBe("cubic-bezier(0.2, 0, 0, 1)");
  });

  it("moves the way the presentation comes in, and back the other way", () => {
    expect(movementOf("navigate", "push")).toBe("push");
    expect(movementOf("back", "push")).toBe("pop");
    expect(movementOf("open", "sheet")).toBe("rise");
    expect(movementOf("dismiss", "sheet")).toBe("fall");
    expect(movementOf("open", "dialog")).toBe("zoom-in");
    expect(movementOf("back", "window")).toBe("zoom-out");
    expect(movementOf("set-state", "root")).toBe("fade");
    // A state change on a sheet, dialog or window stays on that screen: it fades, not replays the entry.
    expect(movementOf("set-state", "sheet")).toBe("fade");
    expect(movementOf("set-state", "dialog")).toBe("fade");
    expect(movementOf("set-state", "window")).toBe("fade");
    for (const m of ["push", "pop", "rise", "fall", "zoom-in", "zoom-out", "fade"] as Movement[]) {
      const frames = keyframesOf(m);
      expect(frames, m).toHaveLength(2);
      expect(frames[1], m).not.toEqual(frames[0]);
    }
  });
});

describe("triggers", () => {
  it("times after: triggers in milliseconds, seconds and the design system's duration tokens", () => {
    expect(afterDelay("after:500ms")).toBe(500);
    expect(afterDelay("after:1.5s")).toBe(1500);
    expect(afterDelay("after:motion.long")).toBeNull();
    expect(afterDelay("tap")).toBeNull();
    const durations = { "motion.long": 4000, breath: 0 };
    expect(afterDelay("after:motion.long", durations)).toBe(4000);
    expect(afterDelay("after:breath", durations)).toBe(0);
    expect(afterDelay("after:missing", durations)).toBeNull();
    expect(afterDelay("after:toString", durations), "only the token's own keys").toBeNull();
    expect(afterDelay("tap", durations)).toBeNull();
  });

  it("matches key: triggers to key presses, modifiers and all", () => {
    const press = (key: string, mods: Partial<Record<"metaKey" | "ctrlKey" | "altKey" | "shiftKey", boolean>> = {}) =>
      ({ key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });
    expect(keyOf("key:escape")).toBe("escape");
    expect(keyOf("tap")).toBe("");
    expect(matchesKey("escape", press("Escape"))).toBe(true);
    expect(matchesKey("escape", press("Esc"))).toBe(true);
    expect(matchesKey("enter", press("Enter"))).toBe(true);
    expect(matchesKey("cmd+k", press("k", { metaKey: true }))).toBe(true);
    expect(matchesKey("cmd+k", press("k"))).toBe(false);
    expect(matchesKey("k", press("k", { ctrlKey: true }))).toBe(false);
    expect(matchesKey("shift+alt+left", press("ArrowLeft", { shiftKey: true, altKey: true }))).toBe(true);
    expect(matchesKey("space", press(" "))).toBe(true);
    expect(matchesKey("a", press("b"))).toBe(false);
  });
});

describe("FrameMotion", () => {
  const element = () => {
    const played: { frames: Keyframe[]; cancelled: boolean }[] = [];
    return {
      played,
      animate(frames: Keyframe[]) {
        const a = { frames, cancelled: false };
        played.push(a);
        return { cancel: () => (a.cancelled = true) };
      },
    };
  };

  it("should cancel the movement still playing when the next one starts", () => {
    const el = element();
    const fm = new FrameMotion();
    fm.play(el, "push", { duration: 300 });
    fm.play(el, "fade", { duration: 300 });
    expect(el.played.map((a) => a.cancelled)).toEqual([true, false]);
    expect(el.played[1]?.frames).toEqual(keyframesOf("fade"));
  });

  it("should cancel the movement still playing when stopped, and stop twice safely", () => {
    const el = element();
    const fm = new FrameMotion();
    fm.stop();
    fm.play(el, "rise", { duration: 300 });
    fm.stop();
    fm.stop();
    expect(el.played.map((a) => a.cancelled)).toEqual([true]);
  });
});

describe("motionInUse", () => {
  const motion = (hasReduced: boolean): Motion => ({ transitions: {}, durations: {}, defaults: {}, hasReduced, problems: [] });

  it("should use transitions loaded for the setting asked for", () => {
    const full = motion(true);
    expect(motionInUse({ motion: full, reduced: false }, false)).toEqual({ motion: full, cut: false });
    const reduced = motion(true);
    expect(motionInUse({ motion: reduced, reduced: true }, true)).toEqual({ motion: reduced, cut: false });
  });

  it("should withhold full motion and cut while reduced transitions load", () => {
    expect(motionInUse({ motion: motion(true), reduced: false }, true)).toEqual({ motion: null, cut: true });
    expect(motionInUse(null, true)).toEqual({ motion: null, cut: true });
  });

  it("should withhold reduced transitions while full ones load after Reduce motion is cleared", () => {
    expect(motionInUse({ motion: motion(true), reduced: true }, false)).toEqual({ motion: null, cut: false });
  });

  it("should cut when asked for less motion and the design system has no reduced mode", () => {
    const m = motion(false);
    expect(motionInUse({ motion: m, reduced: true }, true)).toEqual({ motion: m, cut: true });
  });
});
