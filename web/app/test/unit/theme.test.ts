// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The wireframe theme state: the base modes by default, Neutral and no
// design both no theme, the choice kept per design path, a stale choice
// falling back to the base, and storage that cannot be read.

import { signal } from "@preact/signals";
import type { DesignInfo } from "@c65llc/starboard-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/store.ts", () => ({ app: { model: { value: null } } }));

import { createWireframeTheme, load, resolve, said, storageKey } from "../../src/state/theme.ts";

const design = (over: Partial<DesignInfo> = {}): DesignInfo => ({
  path: "brand",
  contract: "brand/tokens.json",
  hash: "h",
  ok: true,
  axes: [
    { name: "appearance", values: ["light", "dark"], base: "light" },
    { name: "density", values: ["compact", "standard", "relaxed"], base: "standard" },
    { name: "motion", values: [], base: "" },
  ],
  ...over,
});

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});

describe("resolve", () => {
  it("is the base of each axis with values, none for no design, Neutral or a contract that is not ok", () => {
    expect(resolve(design(), { neutral: false, modes: {} })).toEqual({ modes: { appearance: "light", density: "standard" } });
    expect(resolve(undefined, { neutral: false, modes: {} })).toBeNull();
    expect(resolve(design(), { neutral: true, modes: { appearance: "dark" } })).toBeNull();
    expect(resolve(design({ ok: false }), { neutral: false, modes: {} })).toBeNull();
  });

  it("takes the base for an axis or value the contract no longer has", () => {
    const t = resolve(design(), { neutral: false, modes: { appearance: "sepia", density: "compact", gone: "x" } });
    expect(t).toEqual({ modes: { appearance: "light", density: "compact" } });
  });

  it("is announced as the values in axis order, or neutral", () => {
    expect(said(design(), { modes: { appearance: "dark", density: "compact" } })).toBe("Wireframe theme: dark, compact");
    expect(said(design(), null)).toBe("Wireframe theme: neutral");
  });
});

describe("load", () => {
  it("is the base for nothing kept, garbage, or storage that throws", () => {
    expect(load("brand")).toEqual({ neutral: false, modes: {} });
    localStorage.setItem(storageKey("brand"), "{not json");
    expect(load("brand")).toEqual({ neutral: false, modes: {} });
    expect(load("brand", { getItem: () => { throw new Error("blocked"); } })).toEqual({ neutral: false, modes: {} });
  });
});

describe("createWireframeTheme", () => {
  it("draws at the base modes, then in what the viewer chooses, and keeps it by the design's path", () => {
    const d = signal<DesignInfo | undefined>(design());
    const t = createWireframeTheme(d);
    expect(t.theme.value).toEqual({ modes: { appearance: "light", density: "standard" } });
    expect(t.setMode(design(), "appearance", "dark")).toBe("Wireframe theme: dark, standard");
    expect(t.theme.value).toEqual({ modes: { appearance: "dark", density: "standard" } });
    expect(JSON.parse(localStorage.getItem(storageKey("brand")) ?? "null")).toEqual({
      neutral: false,
      modes: { appearance: "dark", density: "standard" },
    });
    // A new session of the same design restores it; another design does not.
    const again = createWireframeTheme(d);
    expect(again.theme.value).toEqual({ modes: { appearance: "dark", density: "standard" } });
    d.value = design({ path: "other" });
    expect(t.theme.value).toEqual({ modes: { appearance: "light", density: "standard" } });
  });

  it("is no theme for Neutral and for no design, and keeps the axes behind Neutral", () => {
    const d = signal<DesignInfo | undefined>(design());
    const t = createWireframeTheme(d);
    t.setMode(design(), "density", "compact");
    expect(t.setNeutral(design(), true)).toBe("Wireframe theme: neutral");
    expect(t.theme.value).toBeNull();
    expect(t.key.value).toBe("null");
    expect(t.view.value).toEqual({ neutral: true, modes: { appearance: "light", density: "compact" } });
    t.setNeutral(design(), false);
    expect(t.theme.value).toEqual({ modes: { appearance: "light", density: "compact" } });
    d.value = undefined;
    expect(t.theme.value).toBeNull();
    expect(t.view.value).toBeNull();
  });

  it("does not change its key when the model does but the theme does not", () => {
    const d = signal<DesignInfo | undefined>(design());
    const t = createWireframeTheme(d);
    const seen: string[] = [];
    t.key.subscribe((k) => seen.push(k));
    d.value = design({ hash: "changed" });
    expect(seen).toHaveLength(1);
  });

  it("still works when storage refuses", () => {
    vi.stubGlobal("localStorage", undefined);
    Object.defineProperty(globalThis, "localStorage", { get: () => { throw new Error("blocked"); }, configurable: true });
    const t = createWireframeTheme(signal<DesignInfo | undefined>(design()));
    expect(t.setMode(design(), "appearance", "dark")).toBe("Wireframe theme: dark, standard");
    expect(t.theme.value).toEqual({ modes: { appearance: "dark", density: "standard" } });
  });
});
