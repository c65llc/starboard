// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { signal } from "@preact/signals";
import type { Files, StarboardCore, Theme } from "@c65llc/starboard-core";
import { describe, expect, it, vi } from "vitest";
import type { Route } from "../../src/router.ts";
import type { WireframeExportDocuments } from "../../src/screens/wireframe-export.ts";
import { createWireframeExportMenu } from "../../src/screens/wireframe-export-menu.ts";

function fixture() {
  const saved: { filename: string; text: string }[] = [];
  const exportSvg = vi.fn(async (filename: string, text: string) => { saved.push({ filename, text }); return true; });
  const host = signal<{ kind: "tauri" | "vscode" | "readonly"; exportSvg?: typeof exportSvg } | null>({ kind: "tauri", exportSvg });
  const files = signal<Files>({ "screens.yaml": "original" });
  const model = signal<WireframeExportDocuments | null>({ screens: [{ id: "demo.first", formFactors: ["phone", "tablet"], states: ["idle", "busy"] }], widgets: [{ id: "toolbar" }, { id: "base-card" }] });
  const reads = signal(1); const notice = signal<string | null>(null);
  const route = signal<Route>({ name: "screens" });
  const choice = signal<{ screen: string; formFactor: string } | null>(null);
  const stateChoice = signal<{ screen: string; state: string } | null>(null);
  const theme = signal<Theme | null>(null);
  const render = vi.fn().mockResolvedValue("<svg>screen</svg>");
  const renderWidget = vi.fn().mockResolvedValue("<svg>widget</svg>");
  const core: Pick<StarboardCore, "render" | "renderWidget"> = { render, renderWidget };
  const menu = createWireframeExportMenu({ state: () => ({ host, files, model, reads, notice }), core: () => core, route: () => route.value, choice: () => choice.value, stateChoice: () => stateChoice.value, theme: () => theme.value });
  return { menu, host, files, model, reads, notice, route, choice, stateChoice, theme, render, renderWidget, saved };
}

describe("current-view SVG menu binding", () => {
  it("offers an enabled File command for the shown screen and its chosen theme/form factor", async () => {
    const f = fixture(); f.choice.value = { screen: "demo.first", formFactor: "tablet" }; f.theme.value = { modes: { appearance: "dark" } };
    const command = f.menu.command();
    expect(command).toMatchObject({ id: "export-wireframe-svg", label: "Export Wireframe SVG…", menu: "file", enabled: true });
    command.run();
    await vi.waitFor(() => expect(f.saved).toEqual([{ filename: "demo.first.tablet.svg", text: "<svg>screen</svg>" }]));
    expect(f.render).toHaveBeenCalledExactlyOnceWith(f.files.value, "demo.first", "tablet", undefined, f.theme.value);
    f.menu.dispose();
  });

  it("exports the state the screen is drawn in", async () => {
    const f = fixture(); f.stateChoice.value = { screen: "demo.first", state: "busy" };
    f.menu.command().run();
    await vi.waitFor(() => expect(f.saved).toEqual([{ filename: "demo.first.busy.phone.svg", text: "<svg>screen</svg>" }]));
    expect(f.render).toHaveBeenCalledExactlyOnceWith(f.files.value, "demo.first", "phone", undefined, undefined, "busy");
    f.menu.dispose();
  });

  it("uses the complete current widget definition, including an inherited identity", async () => {
    const f = fixture(); f.route.value = { name: "widgets", widget: "base-card" };
    f.menu.command().run();
    await vi.waitFor(() => expect(f.saved).toEqual([{ filename: "base-card.widget.svg", text: "<svg>widget</svg>" }]));
    expect(f.renderWidget).toHaveBeenCalledExactlyOnceWith(f.files.value, "base-card", undefined);
    f.menu.dispose();
  });

  it("offers browser downloads to a view-only host", () => {
    const f = fixture(); f.host.value = { kind: "readonly" };
    expect(f.menu.command().enabled).toBe(true);
    f.menu.dispose();
  });

  it("disables missing selections, other views and shells without a save capability", () => {
    const f = fixture();
    f.route.value = { name: "gallery" }; expect(f.menu.command().enabled).toBe(false);
    f.route.value = { name: "screens", screen: "removed" }; expect(f.menu.command().enabled).toBe(false);
    f.route.value = { name: "widgets", widget: "removed" }; expect(f.menu.command().enabled).toBe(false);
    f.route.value = { name: "screens" }; f.host.value = { kind: "vscode" }; expect(f.menu.command().enabled).toBe(false);
    f.host.value = null; expect(f.menu.command().enabled).toBe(false);
    f.menu.dispose();
  });

  it.each(["host", "files", "model", "reads", "route", "choice", "stateChoice", "theme"])("tracks %s changes before saving, even when changed away and back", async field => {
    const f = fixture(); let resolve!: (value: string) => void;
    f.render.mockImplementation(() => new Promise<string>(yes => { resolve = yes; }));
    f.menu.command().run();
    expect(f.menu.command().enabled).toBe(false);
    if (field === "host") { const old = f.host.value; f.host.value = null; f.host.value = old; }
    if (field === "files") { const old = f.files.value; f.files.value = { "screens.yaml": "newer" }; f.files.value = old; }
    if (field === "model") { const old = f.model.value; f.model.value = null; f.model.value = old; }
    if (field === "reads") { f.reads.value++; }
    if (field === "route") { const old = f.route.value; f.route.value = { name: "gallery" }; f.route.value = old; }
    if (field === "choice") { f.choice.value = { screen: "demo.first", formFactor: "tablet" }; f.choice.value = null; }
    if (field === "stateChoice") { f.stateChoice.value = { screen: "demo.first", state: "busy" }; f.stateChoice.value = null; }
    if (field === "theme") { f.theme.value = { modes: { appearance: "dark" } }; f.theme.value = null; }
    expect(f.menu.command().enabled).toBe(true);
    resolve("<svg>late</svg>");
    await new Promise(yes => setTimeout(yes, 0));
    expect(f.saved).toEqual([]);
    f.menu.dispose();
  });

  it("reuses one controller across menu recomputations so only the newest request can save", async () => {
    const f = fixture(); const answers: ((svg: string) => void)[] = [];
    f.render.mockImplementation(() => new Promise<string>(yes => answers.push(yes)));
    f.menu.command().run(); f.menu.command().run();
    answers[0]?.("<svg>older</svg>"); answers[1]?.("<svg>newer</svg>");
    await vi.waitFor(() => expect(f.saved).toEqual([{ filename: "demo.first.phone.svg", text: "<svg>newer</svg>" }]));
    f.menu.dispose();
  });
});
