// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Files, StarboardCore, Theme } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";
import { renderWireframeExport, wireframeExportTarget, WireframeExportError } from "../../src/screens/wireframe-export.ts";

const documents = {
  screens: [{ id: "demo.first", formFactors: ["phone", "tablet"] }, { id: "demo.second", formFactors: ["desktop"] }],
  widgets: [{ id: "toolbar" }, { id: "inherited.card" }],
};
const files: Files = Object.freeze({ "starboard.yaml": "version: 1\n", "docs/screens.yaml": "fixture\n" });
function renderer(svg = '<svg xmlns="http://www.w3.org/2000/svg">exact output</svg>', failure?: unknown) {
  const calls: { kind: string; args: unknown[] }[] = [];
  const core: Pick<StarboardCore, "render" | "renderWidget"> = {
    render: async (...args) => { calls.push({ kind: "screen", args }); if (failure !== undefined) throw failure; return svg; },
    renderWidget: async (...args) => { calls.push({ kind: "widget", args }); if (failure !== undefined) throw failure; return svg; },
  };
  return { core, calls, svg };
}

describe("wireframe export selection", () => {
  it("selects the shown screen and form factor, including first-screen and removed-choice defaults", () => {
    expect(wireframeExportTarget(documents, { name: "screens" }, null)).toEqual({ kind: "screen", id: "demo.first", formFactor: "phone" });
    expect(wireframeExportTarget(documents, { name: "screens", screen: "demo.first" }, { screen: "demo.first", formFactor: "tablet" }))
      .toEqual({ kind: "screen", id: "demo.first", formFactor: "tablet" });
    expect(wireframeExportTarget(documents, { name: "screens", screen: "demo.second" }, { screen: "demo.first", formFactor: "tablet" }))
      .toEqual({ kind: "screen", id: "demo.second", formFactor: "desktop" });
    expect(wireframeExportTarget(documents, { name: "screens" }, { screen: "demo.first", formFactor: "removed" }))
      .toEqual({ kind: "screen", id: "demo.first", formFactor: "phone" });
  });
  it("carries a chosen state other than the screen's first, with the canvas's fallbacks", () => {
    const states = { screens: [{ id: "demo.first", formFactors: ["phone"], states: ["idle", "busy"] }, { id: "demo.second", formFactors: ["desktop"] }], widgets: [] };
    expect(wireframeExportTarget(states, { name: "screens" }, null, { screen: "demo.first", state: "busy" }))
      .toEqual({ kind: "screen", id: "demo.first", formFactor: "phone", state: "busy" });
    expect(wireframeExportTarget(states, { name: "screens" }, null, { screen: "demo.first", state: "idle" }))
      .toEqual({ kind: "screen", id: "demo.first", formFactor: "phone" });
    expect(wireframeExportTarget(states, { name: "screens" }, null, { screen: "demo.first", state: "removed" }))
      .toEqual({ kind: "screen", id: "demo.first", formFactor: "phone" });
    expect(wireframeExportTarget(states, { name: "screens", screen: "demo.second" }, null, { screen: "demo.first", state: "busy" }))
      .toEqual({ kind: "screen", id: "demo.second", formFactor: "desktop" });
  });
  it("selects whole widget definitions, including inherited ones", () => {
    for (const widget of documents.widgets) expect(wireframeExportTarget(documents, { name: "widgets", widget: widget.id }, null)).toEqual({ kind: "widget", id: widget.id });
  });
  it("has no target outside a valid screen or widget document", () => {
    expect(wireframeExportTarget(null, { name: "screens" }, null)).toBeUndefined();
    expect(wireframeExportTarget(documents, { name: "gallery" }, null)).toBeUndefined();
    expect(wireframeExportTarget(documents, { name: "screens", screen: "removed" }, null)).toBeUndefined();
    expect(wireframeExportTarget(documents, { name: "widgets", widget: "removed" }, null)).toBeUndefined();
    expect(wireframeExportTarget({ screens: [], widgets: [] }, { name: "screens" }, null)).toBeUndefined();
    expect(wireframeExportTarget({ screens: [{ id: "empty", formFactors: [] }], widgets: [] }, { name: "screens" }, null)).toBeUndefined();
  });
});

describe("renderWireframeExport", () => {
  it("passes the theme after the absent screen region highlight, preserving output and sources", async () => {
    const { core, calls, svg } = renderer();
    const theme: Theme = { modes: { appearance: "dark" } };
    expect(await renderWireframeExport(core, files, { kind: "screen", id: "demo.first", formFactor: "tablet" }, theme))
      .toEqual({ filename: "demo.first.tablet.svg", mimeType: "image/svg+xml", text: svg });
    expect(calls).toEqual([{ kind: "screen", args: [files, "demo.first", "tablet", undefined, theme] }]);
    expect(files["docs/screens.yaml"]).toBe("fixture\n");
  });
  it("draws a target's state and names the file after it", async () => {
    const { core, calls, svg } = renderer();
    expect(await renderWireframeExport(core, files, { kind: "screen", id: "demo.first", formFactor: "phone", state: "busy" }))
      .toEqual({ filename: "demo.first.busy.phone.svg", mimeType: "image/svg+xml", text: svg });
    expect(calls).toEqual([{ kind: "screen", args: [files, "demo.first", "phone", undefined, undefined, "busy"] }]);
  });
  it("uses the standalone widget renderer and preserves every output byte", async () => {
    const { core, calls, svg } = renderer('<?xml version="1.0"?>\n<svg>雪</svg>\n');
    expect(await renderWireframeExport(core, files, { kind: "widget", id: "inherited.card" }))
      .toEqual({ filename: "inherited.card.widget.svg", mimeType: "image/svg+xml", text: svg });
    expect(calls).toEqual([{ kind: "widget", args: [files, "inherited.card", undefined] }]);
  });
  it("preserves the renderer failure as the cause and gives a next step", async () => {
    const cause = new Error("worker stopped");
    const { core } = renderer("", cause);
    await expect(renderWireframeExport(core, files, { kind: "widget", id: "toolbar" }))
      .rejects.toMatchObject({ name: "WireframeExportError", cause, message: expect.stringMatching(/Could not render.*worker stopped.*retry/i) });
  });
  it("rejects missing fields before rendering", async () => {
    const { core, calls } = renderer();
    await expect(renderWireframeExport(core, files, { kind: "widget", id: "" })).rejects.toBeInstanceOf(WireframeExportError);
    await expect(renderWireframeExport(core, files, { kind: "screen", id: "demo.first", formFactor: "" })).rejects.toBeInstanceOf(WireframeExportError);
    expect(calls).toEqual([]);
  });
  it("suggests a basename rather than interpreting identifiers as export paths", async () => {
    const { core } = renderer();
    const result = await renderWireframeExport(core, files, { kind: "screen", id: "../雪/card", formFactor: "../phone" });
    expect([...result.filename].every(character => character !== "/" && character !== "\\" && character.charCodeAt(0) >= 32)).toBe(true);
    expect(result.filename).not.toMatch(/^\./);
    expect(result.filename).toContain("雪");
    expect(result.filename.endsWith(".svg")).toBe(true);
  });
});
