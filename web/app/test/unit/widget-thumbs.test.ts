// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The library's widget thumbnails (screens/widget-thumbs.ts), on a fake
// core: each key is drawn once; a widget core cannot draw, or a call that
// fails, has no image, so the library falls back to the glyph; a late
// answer for a pruned key is dropped; keys change with the widgets, the
// config, the theme and the contract, and not with line numbers.

import type { Files, Theme, Widget } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { createWidgetThumbs, thumbSrc, widgetThumbKeys } from "../../src/screens/widget-thumbs.ts";

function widget(id: string, label = id, line = 1): Widget {
  return {
    id,
    title: id,
    purpose: "",
    tokens: "",
    base: "",
    line,
    layout: [{ name: id, kind: "card", label } as Widget["layout"][number]],
  };
}

/** A fake core: answers each call when resolved, failing the widgets in broken; throws synchronously for thrown. */
function fakeCore(broken: string[] = [], thrown: string[] = []) {
  const calls: { widget: string; theme: Theme | undefined }[] = [];
  const waiting: (() => void)[] = [];
  const core = {
    renderWidget(_files: Files, w: string, theme?: Theme): Promise<string> {
      if (thrown.includes(w)) throw new Error(`worker gone for ${w}`);
      calls.push({ widget: w, theme });
      return new Promise<string>((resolve, reject) => {
        waiting.push(() => (broken.includes(w) ? reject(new Error(`unknown widget: ${w}`)) : resolve(`<svg>${w}</svg>`)));
      });
    },
  };
  const answer = async () => {
    for (const fn of waiting.splice(0)) fn();
    await new Promise((r) => setTimeout(r, 0));
  };
  return { core, calls, answer };
}

describe("widgetThumbKeys", () => {
  it("keys each widget by its ID and what its drawing depends on, not by line numbers", () => {
    const ws = [widget("a"), widget("b")];
    const keys = widgetThumbKeys(ws, "version: 1\n", null);
    expect([...keys.keys()]).toEqual(["a", "b"]);
    expect(keys.get("a")?.startsWith("a\u0000")).toBe(true);
    expect(widgetThumbKeys([widget("a", "a", 9), widget("b", "b", 12)], "version: 1\n", null)).toEqual(keys);
    for (const other of [
      widgetThumbKeys([widget("a", "changed"), widget("b")], "version: 1\n", null),
      widgetThumbKeys(ws, "version: 2\n", null),
      widgetThumbKeys(ws, "version: 1\n", { modes: { appearance: "dark" } }),
      widgetThumbKeys(ws, "version: 1\n", null, "abc"),
    ]) {
      expect(other.get("a")).not.toBe(keys.get("a"));
    }
  });
});

describe("createWidgetThumbs", () => {
  it("draws each key once, in the theme, and shows it as an image", async () => {
    const { core, calls, answer } = fakeCore();
    const thumbs = createWidgetThumbs(core);
    const dark = { modes: { appearance: "dark" } };
    thumbs.want("k", "card", {}, dark);
    thumbs.want("k", "card", {}, dark);
    expect(calls).toEqual([{ widget: "card", theme: dark }]);
    expect(thumbs.get("k")).toBeUndefined();
    expect(thumbSrc(thumbs.get("k"))).toBeUndefined();
    const before = thumbs.version.value;
    await answer();
    expect(thumbs.version.value).toBe(before + 1);
    expect(thumbs.get("k")).toEqual({ svg: "<svg>card</svg>" });
    expect(thumbSrc(thumbs.get("k"))).toBe(`data:image/svg+xml,${encodeURIComponent("<svg>card</svg>")}`);
    thumbs.want("k", "card", {}, dark);
    expect(calls).toHaveLength(1);
    thumbs.want("n", "card", {}, null);
    expect(calls.at(-1)).toEqual({ widget: "card", theme: undefined });
  });

  it("keeps why a widget could not be drawn, and has no image for it, so the glyph shows", async () => {
    const { core, answer } = fakeCore(["bad"], ["gone"]);
    const thumbs = createWidgetThumbs(core);
    thumbs.want("bad", "bad", {}, null);
    thumbs.want("gone", "gone", {}, null);
    await answer();
    expect(thumbs.get("bad")).toEqual({ error: "unknown widget: bad" });
    expect(thumbs.get("gone")).toEqual({ error: "worker gone for gone" });
    expect(thumbSrc(thumbs.get("bad"))).toBeUndefined();
    expect(thumbSrc(thumbs.get("gone"))).toBeUndefined();
    expect(thumbSrc({ svg: "" })).toBeUndefined();
  });

  it("forgets pruned keys, and drops a late answer for one", async () => {
    const { core, calls, answer } = fakeCore();
    const thumbs = createWidgetThumbs(core);
    thumbs.want("old", "a", {}, null);
    await answer();
    thumbs.want("late", "b", {}, null);
    thumbs.prune(new Set(["late"]));
    expect(thumbs.get("old")).toBeUndefined();
    thumbs.prune(new Set());
    const before = thumbs.version.value;
    await answer();
    expect(thumbs.get("late")).toBeUndefined();
    expect(thumbs.version.value).toBe(before);
    thumbs.want("old", "a", {}, null);
    expect(calls).toHaveLength(3);
  });
});
