// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The guards both ends of the panel read its messages through
// (web/app/src/host/vscode-messages.ts), and the panel's EditLog: a
// message of an unknown type, or one naming a path that is not a clean
// project-relative one (../x, /abs, a\b), is refused before anything acts
// on it, and a write is only ever exactly a change core worked out; after
// a refused one the page says why, offering no Save again. Lint alone
// takes the page's text, and only of a flow file the extension read.

import type { Files } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { refusedNotice } from "@c65llc/starboard-app/src/host/vscode.ts";
import { checkFromExtension, checkToExtension, checkValue, CORE_FNS, MAX_RENDER_REQUESTS, MAX_THEME_AXES, MAX_THEME_NAME } from "@c65llc/starboard-app/src/host/vscode-messages.ts";
import { needsRetry } from "@c65llc/starboard-app/src/state.ts";

import { EditLog, MAX_WRITTEN, withFlowDrafts } from "../../src/panel.ts";

const BAD_PATHS = ["../x", "/abs", "a\\b"];

function refused(v: { ok: boolean }): void {
  expect(v.ok).toBe(false);
}

describe("checkToExtension", () => {
  it("accepts each of the page's requests", () => {
    for (const msg of [
      { type: "readAll", id: 1 },
      { type: "read", id: 2, path: "docs/flows/screens.yaml" },
      { type: "stat", id: 3, path: "starboard.yaml" },
      { type: "write", id: 4, changes: { "docs/flows/screens.yaml": "x", "docs/flows/generated/a.md": null } },
      { type: "core", id: 5, fn: "model", args: [{ "starboard.yaml": "" }] },
      { type: "core", id: 6, fn: "lint", args: [{}, true] },
      { type: "core", id: 7, fn: "edit", args: [{}, [{ op: "set" }]] },
      { type: "core", id: 16, fn: "dryEdit", args: [{}, [{ op: "moveRegionTo" }]] },
      { type: "core", id: 8, fn: "fix", args: [{}] },
      { type: "core", id: 9, fn: "render", args: [{}, "auth.sign-in", "phone"] },
      { type: "core", id: 10, fn: "render", args: [{}, "auth.sign-in", "phone", "credentials"] },
      { type: "core", id: 11, fn: "walkthrough", args: [{}, "sign-in", "phone"] },
      { type: "core", id: 12, fn: "scope", args: [{}] },
      { type: "core", id: 13, fn: "renderMany", args: [{}, [{ screen: "auth.sign-in", formFactor: "phone" }, { screen: "trip.map", formFactor: "" }]] },
      { type: "core", id: 14, fn: "renderMany", args: [{}, []] },
      { type: "core", id: 29, fn: "renderMany", args: [{}, [{ screen: "auth.sign-in", formFactor: "phone", state: "error" }, { screen: "trip.map", formFactor: "", state: "" }]] },
      { type: "core", id: 15, fn: "renderLayout", args: [{}, "auth.sign-in", "phone"] },
      { type: "core", id: 17, fn: "renderLayout", args: [{}, "auth.sign-in", "phone", { modes: { appearance: "dark" } }] },
      { type: "core", id: 18, fn: "renderLayout", args: [{}, "auth.sign-in", "phone", { modes: {} }] },
      { type: "core", id: 19, fn: "renderMany", args: [{}, [{ screen: "a", formFactor: "" }], { modes: { appearance: "dark", density: "compact" } }] },
      { type: "core", id: 20, fn: "render", args: [{}, "auth.sign-in", "phone", "", { modes: { appearance: "dark" } }] },
      { type: "core", id: 21, fn: "render", args: [{}, "auth.sign-in", "phone", "credentials", { modes: {} }] },
      { type: "core", id: 22, fn: "walkthrough", args: [{}, "sign-in", "phone", { modes: { appearance: "dark" } }] },
      { type: "core", id: 23, fn: "renderWidget", args: [{}, "price-card"] },
      { type: "core", id: 24, fn: "renderWidget", args: [{}, "price-card", { modes: { appearance: "dark" } }] },
      { type: "core", id: 29, fn: "playMotion", args: [{}] },
      { type: "core", id: 30, fn: "playMotion", args: [{}, { modes: { motion: "reduced" } }] },
      { type: "core", id: 25, fn: "render", args: [{}, "auth.sign-in", "phone", "", null, "signed-out"] },
      { type: "core", id: 26, fn: "render", args: [{}, "auth.sign-in", "phone", "credentials", { modes: {} }, "error"] },
      { type: "core", id: 27, fn: "renderLayout", args: [{}, "auth.sign-in", "phone", null, "signed-out"] },
      { type: "core", id: 28, fn: "renderLayout", args: [{}, "auth.sign-in", "phone", { modes: { appearance: "dark" } }, "error"] },
      { type: "core", id: 30, fn: "renderLayout", args: [{}, "auth.sign-in", "phone", null, "loading-"] },
      { type: "core", id: 31, fn: "render", args: [{}, "auth.sign-in", "phone", "", null, "signed--out"] },
      { type: "core", id: 32, fn: "renderMany", args: [{}, [{ screen: "a", formFactor: "", state: "s" + "a".repeat(80) }]] },
    ]) {
      expect(checkToExtension(msg), JSON.stringify(msg)).toEqual({ ok: true, value: msg });
    }
  });

  it("refuses an unknown type, and anything that is not a message", () => {
    refused(checkToExtension({ type: "open", id: 1, ref: "x" }));
    refused(checkToExtension({ type: "listDir", id: 1, dir: "docs" }));
    refused(checkToExtension({ type: "readBlob", id: 1, path: "a.png" }));
    refused(checkToExtension({ id: 1 }));
    refused(checkToExtension(null));
    refused(checkToExtension("readAll"));
    refused(checkToExtension([{ type: "readAll", id: 1 }]));
  });

  it("refuses a request without an id", () => {
    refused(checkToExtension({ type: "readAll" }));
    refused(checkToExtension({ type: "read", id: -1, path: "a" }));
    refused(checkToExtension({ type: "read", id: 1.5, path: "a" }));
  });

  it("refuses ../x, /abs and a\\b wherever a path goes", () => {
    for (const p of BAD_PATHS) {
      refused(checkToExtension({ type: "read", id: 1, path: p }));
      refused(checkToExtension({ type: "stat", id: 1, path: p }));
      refused(checkToExtension({ type: "write", id: 1, changes: { [p]: "x" } }));
      refused(checkToExtension({ type: "core", id: 1, fn: "model", args: [{ [p]: "" }] }));
    }
    refused(checkToExtension({ type: "read", id: 1, path: "" }));
    refused(checkToExtension({ type: "read", id: 1, path: "a//b" }));
    refused(checkToExtension({ type: "read", id: 1, path: "./a" }));
  });

  it("refuses a core function the web app never calls", () => {
    expect([...CORE_FNS].sort()).toEqual(["dryEdit", "edit", "fix", "linkWidget", "lint", "model", "playMotion", "previewWidget", "render", "renderLayout", "renderMany", "renderWidget", "renderWidgetLayout", "scene", "scope", "walkthrough", "widgetScene"]);
    for (const fn of ["format", "generate", "close", "constructor", "__proto__", "toString"]) {
      refused(checkToExtension({ type: "core", id: 1, fn, args: [{}] }));
    }
  });

  it("refuses a theme that is not exactly {modes} of short strings", () => {
    const at = (fn: string, theme: unknown): unknown =>
      checkToExtension({
        type: "core",
        id: 1,
        fn,
        args:
          fn === "renderMany"
            ? [{}, [], theme]
            : fn === "render"
              ? [{}, "a", "b", "", theme]
              : (fn === "renderWidget" || fn === "renderWidgetLayout" || fn === "widgetScene")
                ? [{}, "a", theme]
                : [{}, "a", "b", theme],
      });
    const many = (n: number): Record<string, string> => Object.fromEntries(Array.from({ length: n }, (_, i) => [`axis${i}`, "v"]));
    for (const fn of ["render", "renderMany", "renderLayout", "renderWidget", "renderWidgetLayout", "scene", "widgetScene", "walkthrough"]) {
      expect((at(fn, { modes: many(MAX_THEME_AXES) }) as { ok: boolean }).ok, fn).toBe(true);
      expect((at(fn, { modes: { ["a".repeat(MAX_THEME_NAME)]: "v" } }) as { ok: boolean }).ok, fn).toBe(true);
      for (const bad of [
        { modes: {}, extra: 1 },
        { modes: {}, name: "x" },
        {},
        { mode: {} },
        { modes: [] },
        { modes: "dark" },
        { modes: { appearance: 1 } },
        { modes: { appearance: null } },
        { modes: { appearance: { x: 1 } } },
        { modes: many(MAX_THEME_AXES + 1) },
        { modes: { ["a".repeat(MAX_THEME_NAME + 1)]: "v" } },
        { modes: { appearance: "v".repeat(MAX_THEME_NAME + 1) } },
        null,
        "dark",
        [],
        7,
      ]) {
        expect((at(fn, bad) as { ok: boolean }).ok, `${fn} ${JSON.stringify(bad)}`).toBe(false);
      }
    }
    refused(checkToExtension({ type: "core", id: 1, fn: "renderLayout", args: [{}, "a", "b", { modes: { "": "dark" } }] }));
    // __proto__ and constructor are plain axis names (JSON.parse makes them own keys): accepted, and nothing is polluted.
    for (const name of ["__proto__", "constructor", "toString"]) {
      const theme: unknown = JSON.parse(`{"modes":{${JSON.stringify(name)}:"dark"}}`);
      expect((at("renderLayout", theme) as { ok: boolean }).ok, name).toBe(true);
      expect(({} as Record<string, unknown>)["dark"]).toBeUndefined();
    }
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, "dark")).toBe(false);
    refused(checkToExtension({ type: "core", id: 1, fn: "renderLayout", args: [{}, "a", "b", { modes: {} }, "Not a state"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderLayout", args: [{}, "a", "b", { modes: {} }, "x", "y"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderLayout", args: [{}, "a", "b", null, ""] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderLayout", args: [{}, "a", "b", null, "1st"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderLayout", args: [{}, "a", "b", null] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "render", args: [{}, "a", "b", "", null, 7] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "render", args: [{}, "a", "b", 1, null, "busy"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "scene", args: [{}, "a", "b", null, "busy"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "playMotion", args: [{}, null] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "playMotion", args: [{}, { modes: {} }, "x"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderMany", args: [{}, [], { modes: {} }, "x"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderMany", args: [{}, [{ screen: "a", formFactor: "", state: "Not a state" }]] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderMany", args: [{}, [{ screen: "a", formFactor: "", state: 7 }]] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderMany", args: [{}, [{ screen: "a", formFactor: "", region: "r" }]] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "walkthrough", args: [{}, "a", "b", { modes: {} }, "x"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "walkthrough", args: [{}, "a", { modes: {} }] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "render", args: [{}, "a", "b", "", { modes: {} }, "x", "y"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "render", args: [{}, "a", "b", { modes: {} }] }));
  });

  it("refuses a core call whose arguments are not that call's", () => {
    refused(checkToExtension({ type: "core", id: 1, fn: "model", args: [] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "model", args: "files" }));
    refused(checkToExtension({ type: "core", id: 1, fn: "lint", args: [{}, "strict"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "edit", args: [{}, ["op"]] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "edit", args: [{}] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "dryEdit", args: [{}] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "dryEdit", args: [{}, ["op"]] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "fix", args: [{}, {}] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "render", args: [{}, "a"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "render", args: [{}, "a", 2] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "walkthrough", args: [{}, "a", "b", "c"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderLayout", args: [{}, "a"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderLayout", args: [{}, "a", "b", "c"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderLayout", args: [{}, "a", 2] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderMany", args: [{}] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderWidget", args: [{}] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderWidget", args: [{}, 2] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderWidget", args: [{}, "a", "b"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderWidget", args: [{}, "a", { modes: {} }, "x"] }));
    const req = { screen: "a", formFactor: "phone" };
    expect(checkToExtension({ type: "core", id: 1, fn: "renderMany", args: [{}, Array<typeof req>(MAX_RENDER_REQUESTS).fill(req)] }).ok).toBe(true);
    refused(checkToExtension({ type: "core", id: 1, fn: "renderMany", args: [{}, Array<typeof req>(MAX_RENDER_REQUESTS + 1).fill(req)] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderMany", args: [{}, "a"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderMany", args: [{}, [{ screen: "a" }]] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderMany", args: [{}, [{ screen: "a", formFactor: 2 }]] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderMany", args: [{}, [{ screen: "a", formFactor: "b", region: "c" }]] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "renderMany", args: [{}, [{ screen: "a", formFactor: "b" }], "x"] }));
    refused(checkToExtension({ type: "core", id: 1, fn: "model", args: [{ "a.md": 3 }] }));
  });

  it("refuses an empty write, or one of anything but text and deletions", () => {
    refused(checkToExtension({ type: "write", id: 1, changes: {} }));
    refused(checkToExtension({ type: "write", id: 1, changes: { "a.md": 1 } }));
    refused(checkToExtension({ type: "write", id: 1, changes: "a.md" }));
    refused(checkToExtension({ type: "write", id: 1 }));
  });

  it("checks the test-only messages' shapes", () => {
    expect(checkToExtension({ type: "rendered", heading: "Sign in", tabs: ["phone"], nodes: 0, thumbs: 0, notice: "", flows: ["add-activity"] }).ok).toBe(true);
    expect(checkToExtension({ type: "applied", outcome: "saved" }).ok).toBe(true);
    refused(checkToExtension({ type: "rendered", heading: "x", tabs: [], nodes: 0, notice: "", flows: [] }));
    refused(checkToExtension({ type: "rendered", heading: "x", tabs: [], nodes: 0, thumbs: -1, notice: "", flows: [] }));
    refused(checkToExtension({ type: "rendered", heading: 1, tabs: [], nodes: 0, notice: "", flows: [] }));
    refused(checkToExtension({ type: "rendered", heading: "x", tabs: [1], nodes: 0, notice: "", flows: [] }));
    refused(checkToExtension({ type: "rendered", heading: "x", tabs: [], notice: "", flows: [] }));
    refused(checkToExtension({ type: "rendered", heading: "x", tabs: [], nodes: 0, flows: [] }));
    refused(checkToExtension({ type: "rendered", heading: "x", tabs: [], nodes: 0, notice: "" }));
    refused(checkToExtension({ type: "rendered", heading: "x", tabs: [], nodes: 0, notice: "", flows: [1] }));
    refused(checkToExtension({ type: "applied" }));
  });
});

describe("checkFromExtension", () => {
  it("accepts bounded removal dialog actions without admitting arbitrary commands", () => {
    for (const action of ["remove-open", "remove", "remove-cancel"]) {
      const message = { type: "test-widget", action, fields: { id: "note", title: "Note", purpose: "" } };
      expect(checkFromExtension(message)).toEqual({ ok: true, value: message });
    }
  });

  it("accepts only fixed widget dialog actions and bounded named fields", () => {
    const message = { type: "test-widget", action: "open", fields: { id: "note", title: "Note", purpose: "" } };
    expect(checkFromExtension(message)).toEqual({ ok: true, value: message });
    for (const wrong of [{ ...message, action: "execute" }, { ...message, fields: {} }, { ...message, fields: { ...message.fields, title: "x".repeat(4097) } }, { ...message, fields: { ...message.fields, id: 42 } }]) refused(checkFromExtension(wrong));
  });

  it("accepts a reply, a reload, a reread, a test-apply and a test-fix", () => {
    expect(checkFromExtension({ type: "reply", id: 1, ok: true, value: null }).ok).toBe(true);
    expect(checkFromExtension({ type: "reply", id: 1, ok: false, error: "no", name: "PanelRefusal" }).ok).toBe(true);
    expect(checkFromExtension({ type: "reload" })).toEqual({ ok: true, value: { type: "reload" } });
    expect(checkFromExtension({ type: "reload", fileSetChanged: true })).toEqual({ ok: true, value: { type: "reload", fileSetChanged: true } });
    expect(checkFromExtension({ type: "reload", fileSetChanged: "yes" })).toEqual({ ok: true, value: { type: "reload" } });
    expect(checkFromExtension({ type: "reread", reason: "x has unsaved changes." })).toEqual({
      ok: true,
      value: { type: "reread", reason: "x has unsaved changes." },
    });
    expect(checkFromExtension({ type: "test-apply", ops: [{ op: "set" }] }).ok).toBe(true);
    expect(checkFromExtension({ type: "test-fix" })).toEqual({ ok: true, value: { type: "test-fix" } });
    expect(checkFromExtension({ type: "test-lint", flow: "add-activity", body: "x" })).toEqual({
      ok: true,
      value: { type: "test-lint", flow: "add-activity", body: "x" },
    });
    expect(checkFromExtension({ type: "test-history", action: "undo" })).toEqual({ ok: true, value: { type: "test-history", action: "undo" } });
    expect(checkFromExtension({ type: "test-history", action: "edit", ops: [{ op: "set" }] })).toEqual({
      ok: true,
      value: { type: "test-history", action: "edit", ops: [{ op: "set" }] },
    });
  });

  it("refuses an unknown type, and a malformed reply", () => {
    refused(checkFromExtension({ type: "open" }));
    refused(checkFromExtension({ type: "readAll", id: 1 }));
    refused(checkFromExtension(undefined));
    refused(checkFromExtension({ type: "reply", ok: true }));
    refused(checkFromExtension({ type: "reply", id: 1, ok: false }));
    refused(checkFromExtension({ type: "test-apply", ops: "x" }));
    refused(checkFromExtension({ type: "reread" }));
    refused(checkFromExtension({ type: "reread", reason: 1 }));
    refused(checkFromExtension({ type: "test-lint", flow: "add-activity" }));
    refused(checkFromExtension({ type: "test-history", action: "edit" }));
    refused(checkFromExtension({ type: "test-history", action: "drop" }));
  });
});

describe("refusedNotice", () => {
  it("says why, and offers no Save again: the change it would save is gone", () => {
    const notice = refusedNotice("x.svg has unsaved changes.");
    expect(notice).toContain("x.svg has unsaved changes.");
    expect(needsRetry(notice)).toBe(false);
  });
});

describe("checkValue", () => {
  it("refuses a readAll whose files or listed paths are ../x, /abs or a\\b", () => {
    const good = { files: { "starboard.yaml": "" }, content: "docs/flows", listedOnly: ["src/a.kt"] };
    expect(checkValue("readAll", good).ok).toBe(true);
    for (const p of BAD_PATHS) {
      refused(checkValue("readAll", { ...good, files: { [p]: "" } }));
      refused(checkValue("readAll", { ...good, listedOnly: [p] }));
    }
  });

  it("checks each answer's shape against what was asked", () => {
    expect(checkValue("read", null).ok).toBe(true);
    expect(checkValue("read", "text").ok).toBe(true);
    refused(checkValue("read", 3));
    expect(checkValue("stat", { mtime: 1, size: 2 }).ok).toBe(true);
    expect(checkValue("stat", null).ok).toBe(true);
    refused(checkValue("stat", { mtime: "1", size: 2 }));
    expect(checkValue("write", null).ok).toBe(true);
    refused(checkValue("write", "done"));
    expect(checkValue("core", { screens: [] }).ok).toBe(true);
    expect(checkValue("core", "<svg/>").ok).toBe(true);
    refused(checkValue("core", undefined));
  });
});

describe("EditLog", () => {
  const base = { "docs/flows/screens.yaml": "old" };

  it("matches only a result's exact files, and gives back the read it was worked out from", () => {
    const log = new EditLog();
    log.add({ "docs/flows/screens.yaml": "new" }, base);
    expect(log.find({ "docs/flows/screens.yaml": "new" })).toEqual(base);
    expect(log.find({ "docs/flows/screens.yaml": "new\nInjected" })).toBeUndefined();
    expect(log.find({ "docs/flows/screens.yaml": "new", "starboard.yaml": "x" })).toBeUndefined();
    expect(log.find({})).toBeUndefined();
  });

  it("matches a deletion only as null", () => {
    const log = new EditLog();
    log.add({ "docs/flows/generated/a.md": null }, base);
    expect(log.find({ "docs/flows/generated/a.md": null })).toEqual(base);
    expect(log.find({ "docs/flows/generated/a.md": "" })).toBeUndefined();
  });

  it("after a write, admits its exact inverse (undo) and itself again (redo), each with the read it applies to", () => {
    const log = new EditLog();
    const B = { "docs/flows/screens.yaml": "old", "starboard.yaml": "version: 1" };
    const C = { "docs/flows/screens.yaml": "new", "docs/flows/generated/a.md": "made" };
    log.add(C, B);
    // Nothing is written yet: the inverse is no change this panel made.
    const inverse = { "docs/flows/screens.yaml": "old", "docs/flows/generated/a.md": null };
    expect(log.find(inverse)).toBeUndefined();
    log.wrote(C, B);
    // Undo: the texts before, onto the files as the write left them.
    expect(log.find(inverse)).toEqual({ "docs/flows/screens.yaml": "new", "docs/flows/generated/a.md": "made" });
    // Redo: the same change again, onto the read it was worked out from.
    expect(log.find(C)).toEqual(B);
    log.wrote(inverse, { "docs/flows/screens.yaml": "new", "docs/flows/generated/a.md": "made" });
    expect(log.find(C)).toEqual({ "docs/flows/screens.yaml": "old" });
    expect(log.find(inverse)).toEqual({ "docs/flows/screens.yaml": "new", "docs/flows/generated/a.md": "made" });
  });

  it("still refuses any text that is not a result, an exact inverse or a re-apply", () => {
    const log = new EditLog();
    log.add({ "a.md": "2" }, { "a.md": "1" });
    log.wrote({ "a.md": "2" }, { "a.md": "1" });
    expect(log.find({ "a.md": "1" })).toEqual({ "a.md": "2" });
    expect(log.find({ "a.md": "arbitrary text" })).toBeUndefined();
    expect(log.find({ "a.md": "1\n" })).toBeUndefined();
    expect(log.find({ "a.md": null })).toBeUndefined();
    expect(log.find({ "a.md": "1", "b.md": "1" })).toBeUndefined();
    expect(log.find({ "b.md": "1" })).toBeUndefined();
    // A write that matched nothing admits nothing.
    log.wrote({ "a.md": "arbitrary text" }, { "a.md": "2" });
    expect(log.find({ "a.md": "arbitrary text" })).toBeUndefined();
  });

  it("where two admitted changes write the same texts onto different files, gives the one whose files are there now", () => {
    const log = new EditLog();
    // An edit 1 → 2, written; then 2 → 3, written: undoing that writes 2 onto 3,
    // the very texts the first edit wrote onto 1.
    log.add({ "a.md": "2" }, { "a.md": "1" });
    log.wrote({ "a.md": "2" }, { "a.md": "1" });
    log.add({ "a.md": "3" }, { "a.md": "2" });
    log.wrote({ "a.md": "3" }, { "a.md": "2" });
    const now = (text: string) => (base: Files) => base["a.md"] === text;
    expect(log.find({ "a.md": "2" }, now("3"))).toEqual({ "a.md": "3" });
    expect(log.find({ "a.md": "2" }, now("1"))).toEqual({ "a.md": "1" });
    expect(log.find({ "a.md": "2" }, now("9"))).toBeUndefined();
    // The write takes the one it used, and keeps the other.
    log.wrote({ "a.md": "2" }, { "a.md": "3" });
    expect(log.find({ "a.md": "2" }, now("1"))).toEqual({ "a.md": "1" });
  });

  it("walks a chain of writes back and forth, and forgets it all on clear", () => {
    const log = new EditLog();
    log.add({ "a.md": "2" }, { "a.md": "1" });
    log.wrote({ "a.md": "2" }, { "a.md": "1" });
    log.add({ "a.md": "3" }, { "a.md": "2" });
    log.wrote({ "a.md": "3" }, { "a.md": "2" });
    // Each step finds the files as the last write left them.
    let at = "3";
    for (const text of ["2", "1", "2", "3"]) {
      const base = log.find({ "a.md": text }, (b) => b["a.md"] === at);
      expect(base).toEqual({ "a.md": at });
      log.wrote({ "a.md": text }, base as Files);
      at = text;
    }
    log.clear();
    for (const text of ["1", "2", "3"]) expect(log.find({ "a.md": text })).toBeUndefined();
  });

  it("keeps the inverses of the newest writes, as many as the screen editor's history", () => {
    const log = new EditLog();
    for (let i = 1; i <= MAX_WRITTEN; i++) {
      log.add({ "a.md": String(i) }, { "a.md": String(i - 1) });
      log.wrote({ "a.md": String(i) }, { "a.md": String(i - 1) });
    }
    // Every step of a full history can still be undone.
    expect(log.find({ "a.md": "0" })).toEqual({ "a.md": "1" });
    log.add({ "a.md": "x" }, { "a.md": String(MAX_WRITTEN) });
    log.wrote({ "a.md": "x" }, { "a.md": String(MAX_WRITTEN) });
    expect(log.find({ "a.md": "0" })).toBeUndefined();
  });

  it("keeps only the newest results", () => {
    const log = new EditLog();
    for (let i = 0; i < 20; i++) log.add({ "a.md": String(i) }, base);
    expect(log.find({ "a.md": "0" })).toBeUndefined();
    expect(log.find({ "a.md": "19" })).toEqual(base);
  });
});

describe("withFlowDrafts", () => {
  const flow = "docs/flows/flows/a.md";
  const read = { "starboard.yaml": "config", "docs/flows/screens.yaml": "screens", [flow]: "saved" };

  it("lays the page's text of a flow file the extension read over the extension's read", () => {
    expect(withFlowDrafts(read, { ...read, [flow]: "typed" }, [flow])).toEqual({ ...read, [flow]: "typed" });
  });

  it("keeps the extension's text of every other path, and adds no path the page made up", () => {
    const page = { "starboard.yaml": "forged", "docs/flows/screens.yaml": "forged", [flow]: "saved", "docs/flows/flows/new.md": "forged" };
    expect(withFlowDrafts(read, page, [flow, "docs/flows/flows/new.md"])).toEqual(read);
  });

  it("does not drop a file the page left out", () => {
    expect(withFlowDrafts(read, {}, [flow])).toEqual(read);
  });
});


describe("widget geometry messages", () => {
  it("accepts an ID and optional theme while rejecting malformed geometry requests", () => {
    for (const args of [[{}, "toolbar"], [{}, "toolbar", { modes: { appearance: "dark" } }]]) {
      expect(checkToExtension({ type: "core", id: 1, fn: "renderWidgetLayout", args }).ok).toBe(true);
    }
    for (const args of [[{}], [{}, 2], [{}, "toolbar", { modes: {}, extra: 1 }], [{}, "toolbar", { modes: {} }, "extra"]]) {
      expect(checkToExtension({ type: "core", id: 1, fn: "renderWidgetLayout", args }).ok).toBe(false);
    }
  });
});

it("validates scene screen/widget argument shapes without expanding write capabilities", () => {
 for (const [fn, args] of [
  ["scene", [{}, "a.b", ""]], ["scene", [{}, "a.b", "phone", {modes: {}}]],
  ["widgetScene", [{}, "badge"]], ["widgetScene", [{}, "badge", {modes: {}}]],
 ]) expect(checkToExtension({type: "core", id: 1, fn, args}).ok).toBe(true);
 for (const [fn, args] of [
  ["scene", [{}, "a.b"]], ["scene", [{}, 2, "phone"]], ["scene", [{}, "a.b", "phone", {modes: {}, extra: true}]],
  ["widgetScene", [{}]], ["widgetScene", [{}, 2]], ["widgetScene", [{}, "badge", {modes: {}}, "extra"]],
 ]) expect(checkToExtension({type: "core", id: 1, fn, args}).ok).toBe(false);
});

describe("unsaved widget preview protocol", () => {
  const ops = [{ op: "addWidget", value: { id: "draft-widget" } }];
  it("accepts explicit candidate ops, widget identity and the existing optional theme", () => {
    for (const args of [[{}, ops, "draft-widget"], [{}, ops, "draft-widget", { modes: { appearance: "dark", density: "compact" } }]]) {
      const request = { type: "core", id: 91, fn: "previewWidget", args };
      expect(checkToExtension(request)).toEqual({ ok: true, value: request });
    }
  });
  it("refuses malformed files, operations, identity and theme before calling core", () => {
    for (const args of [
      [{ "../outside": "text" }, ops, "draft-widget"], [{}, {}, "draft-widget"], [{}, [null], "draft-widget"],
      [{}, ops, 7], [{}, ops, ""], [{}, ops, "draft-widget", { modes: { appearance: 7 } }], [{}, ops, "draft-widget", {}, "extra"],
    ]) expect(checkToExtension({ type: "core", id: 92, fn: "previewWidget", args }).ok).toBe(false);
  });
});

// Both fixed probes must survive the independently merged editor features.
it("keeps the export and widget-removal test probes bounded and distinct", () => {
  const exportProbe = { type: "test-export-svg" };
  const removalProbe = { type: "test-widget", action: "remove", fields: { id: "note", title: "Note", purpose: "" } };
  expect(checkFromExtension(exportProbe)).toEqual({ ok: true, value: exportProbe });
  for (const action of ["remove-open", "remove", "remove-cancel"]) {
    const probe = { ...removalProbe, action };
    expect(checkFromExtension(probe)).toEqual({ ok: true, value: probe });
  }
  expect(checkFromExtension({ ...exportProbe, filename: "caller.svg" }).ok).toBe(false);
  expect(checkFromExtension({ ...removalProbe, action: "execute-script" }).ok).toBe(false);
});

describe("widget token-link boundary", () => {
  it("accepts exactly files and a bounded widget identifier", () => {
    const message = {type: "core", id: 80, fn: "linkWidget", args: [{}, "price-card"]};
    expect(checkToExtension(message)).toEqual({ok: true, value: message});
  });
  it("refuses missing, blank, oversized, non-string and extra arguments", () => {
    for (const args of [[], [{}], [{}, ""], [{}, "x".repeat(4097)], [{}, null], [{}, 42], [{}, "price-card", {}]]) {
      expect(checkToExtension({type: "core", id: 81, fn: "linkWidget", args}).ok).toBe(false);
    }
  });
});
