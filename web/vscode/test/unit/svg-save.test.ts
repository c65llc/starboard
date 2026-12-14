// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Files } from "@c65llc/starboard-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as vscode from "vscode";

import { SvgExportLog } from "../../src/svg-export-log.ts";
import type { SvgExportGrant } from "../../src/svg-export-log.ts";
import { saveSvgExport, SvgSaveError } from "../../src/svg-save.ts";
import { disk, openDocuments } from "./vscode-stub.ts";

const files: Files = { "starboard.yaml": "registry", "screens/home.yaml": "screen" };
const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>é🌲</text></svg>\n';
const root = vscode.Uri.file("/project");
const destination = vscode.Uri.file("/exports/wireframe.svg");
const filename = "home-tablet.svg";

function fixture() {
  const log = new SvgExportLog();
  log.begin(files).record(svg);
  const grant = log.claim(svg, files) as SvgExportGrant;
  const context = { root, readSources: vi.fn(async (): Promise<Files> => files) };
  const choose = vi.fn<(options: vscode.SaveDialogOptions) => Promise<vscode.Uri | undefined>>(async () => destination);
  return { log, grant, context, choose };
}

beforeEach(() => { disk.clear(); openDocuments.length = 0; });
afterEach(() => vi.restoreAllMocks());

describe("the extension's SVG save boundary", () => {
  it("writes exact UTF-8 only to the dialog destination, without touching project sources", async () => {
    const f = fixture();
    const source = vscode.Uri.joinPath(root, "starboard.yaml");
    const original = new TextEncoder().encode("registry");
    disk.set(source.fsPath, original);
    expect(await saveSvgExport(f.context, filename, svg, f.grant, f.choose)).toBe(true);
    expect(disk.get(destination.fsPath)).toEqual(new TextEncoder().encode(svg));
    expect(disk.get(source.fsPath)).toEqual(original);
    const options = f.choose.mock.calls[0]?.[0];
    expect(options?.defaultUri?.toString()).toBe(vscode.Uri.joinPath(root, filename).toString());
    expect(options?.filters).toEqual({ SVG: ["svg"] });
    expect(f.choose).toHaveBeenCalledTimes(1);
  });

  it("uses the editor dialog when no test dialog is injected", async () => {
    const f = fixture();
    const choose = vi.spyOn(vscode.window, "showSaveDialog").mockResolvedValueOnce(destination);
    expect(await saveSvgExport(f.context, filename, svg, f.grant)).toBe(true);
    expect(choose).toHaveBeenCalledTimes(1);
    expect(disk.get(destination.fsPath)).toEqual(new TextEncoder().encode(svg));
  });

  it("retains a non-Error rejection as the original cause", async () => {
    const f = fixture();
    f.choose.mockRejectedValueOnce("dialog service refused");
    await expect(saveSvgExport(f.context, filename, svg, f.grant, f.choose)).rejects.toMatchObject({
      name: "SvgSaveError", cause: "dialog service refused", message: expect.stringMatching(/dialog service refused.*retry/i),
    });
    expect(disk.size).toBe(0);
  });

  it("treats cancellation as no write", async () => {
    const f = fixture();
    f.choose.mockResolvedValueOnce(undefined);
    expect(await saveSvgExport(f.context, filename, svg, f.grant, f.choose)).toBe(false);
    expect(disk.size).toBe(0);
  });

  it("refuses unsafe requests before reading sources or showing a dialog", async () => {
    const f = fixture();
    await expect(saveSvgExport(f.context, "../other.svg", svg, f.grant, f.choose)).rejects.toThrow(SvgSaveError);
    expect(f.context.readSources).not.toHaveBeenCalled();
    expect(f.choose).not.toHaveBeenCalled();
    expect(disk.size).toBe(0);
  });

  it("refuses stale source text before showing a dialog", async () => {
    const f = fixture();
    f.context.readSources.mockResolvedValueOnce({ ...files, "screens/home.yaml": "changed" });
    await expect(saveSvgExport(f.context, filename, svg, f.grant, f.choose)).rejects.toThrow(/changed.*retry/i);
    expect(f.choose).not.toHaveBeenCalled();
    expect(disk.size).toBe(0);
  });

  it("refuses a non-SVG destination chosen in the dialog", async () => {
    const f = fixture();
    f.choose.mockResolvedValueOnce(vscode.Uri.joinPath(root, "starboard.yaml"));
    await expect(saveSvgExport(f.context, filename, svg, f.grant, f.choose)).rejects.toThrow(/\.svg.*choose/i);
    expect(disk.size).toBe(0);
  });

  it("refuses a dirty destination without changing disk or the buffer", async () => {
    const f = fixture();
    const old = new TextEncoder().encode("old SVG");
    disk.set(destination.fsPath, old);
    const document = { uri: destination, isDirty: true };
    openDocuments.push(document);
    await expect(saveSvgExport(f.context, filename, svg, f.grant, f.choose)).rejects.toThrow(/unsaved.*save.*choose/i);
    expect(disk.get(destination.fsPath)).toEqual(old);
    expect(document.isDirty).toBe(true);
  });

  it("refuses case-equivalent and normalized destination paths with dirty buffers", async () => {
    for (const [opened, chosen] of [
      ["/exports/Wireframe.svg", "/exports/wireframe.svg"],
      ["/exports/Σ.svg", "/exports/ς.svg"],
      ["/exports/cafe\u0301.svg", "/exports/café.svg"],
    ] as const) {
      const f = fixture();
      f.choose.mockResolvedValueOnce(vscode.Uri.file(chosen));
      openDocuments.push({ uri: vscode.Uri.file(opened), isDirty: true });
      await expect(saveSvgExport(f.context, filename, svg, f.grant, f.choose)).rejects.toThrow(/unsaved.*save.*choose/i);
      expect(disk.size).toBe(0);
      openDocuments.length = 0;
    }
  });

  it("preserves distinct provider identities while checking dirty paths", async () => {
    const parts = { scheme: "memfs", authority: "provider", path: "/exports/wireframe.svg", query: "version=1", fragment: "selected" };
    for (const changed of [{ scheme: "other" }, { authority: "other" }, { query: "version=2" }, { fragment: "other" }, { path: "/other.svg" }]) {
      disk.clear();
      openDocuments.length = 0;
      const f = fixture();
      const chosen = Object.assign(vscode.Uri.file(parts.path), parts);
      const opened = Object.assign(vscode.Uri.file(parts.path), parts, changed);
      f.choose.mockResolvedValueOnce(chosen);
      openDocuments.push({ uri: opened, isDirty: true });
      expect(await saveSvgExport(f.context, filename, svg, f.grant, f.choose)).toBe(true);
      expect(disk.get(chosen.fsPath)).toEqual(new TextEncoder().encode(svg));
      expect(openDocuments[0]?.isDirty).toBe(true);
    }
  });

  it("checks dirty buffers after the final source read has completed", async () => {
    const f = fixture();
    f.context.readSources.mockImplementationOnce(async () => files).mockImplementationOnce(async () => {
      openDocuments.push({ uri: destination, isDirty: true });
      return files;
    });
    await expect(saveSvgExport(f.context, filename, svg, f.grant, f.choose)).rejects.toThrow(/unsaved/i);
    expect(disk.size).toBe(0);
  });

  it("allows a clean destination and leaves an unrelated dirty buffer untouched", async () => {
    const f = fixture();
    openDocuments.push({ uri: destination, isDirty: false }, { uri: vscode.Uri.file("/other.svg"), isDirty: true });
    expect(await saveSvgExport(f.context, filename, svg, f.grant, f.choose)).toBe(true);
    expect(openDocuments[1]?.isDirty).toBe(true);
  });

  it("rechecks changed sources after the user chooses a destination", async () => {
    const f = fixture();
    f.context.readSources.mockResolvedValueOnce(files).mockResolvedValueOnce({ ...files, added: "new" });
    await expect(saveSvgExport(f.context, filename, svg, f.grant, f.choose)).rejects.toThrow(/changed.*retry/i);
    expect(disk.size).toBe(0);
  });

  it("invalidates a pending dialog even when sources change away and back", async () => {
    const f = fixture();
    f.choose.mockImplementationOnce(async () => { f.log.clear(); return destination; });
    await expect(saveSvgExport(f.context, filename, svg, f.grant, f.choose)).rejects.toThrow(/changed.*retry/i);
    expect(disk.size).toBe(0);
  });

  it("preserves source-read failures and gives a recovery step", async () => {
    const f = fixture();
    const cause = new Error("source read unavailable");
    f.context.readSources.mockRejectedValueOnce(cause);
    await expect(saveSvgExport(f.context, filename, svg, f.grant, f.choose)).rejects.toMatchObject({ name: "SvgSaveError", cause, message: expect.stringMatching(/source read unavailable.*retry/i) });
    expect(f.choose).not.toHaveBeenCalled();
  });

  it("preserves dialog failures and gives a recovery step", async () => {
    const f = fixture();
    const cause = new Error("dialog unavailable");
    f.choose.mockRejectedValueOnce(cause);
    await expect(saveSvgExport(f.context, filename, svg, f.grant, f.choose)).rejects.toMatchObject({ name: "SvgSaveError", cause, message: expect.stringMatching(/dialog unavailable.*retry/i) });
    expect(disk.size).toBe(0);
  });

  it("preserves filesystem write failures instead of reporting a save", async () => {
    const f = fixture();
    const cause = new Error("destination permission denied");
    vi.spyOn(vscode.workspace.fs, "writeFile").mockRejectedValueOnce(cause);
    await expect(saveSvgExport(f.context, filename, svg, f.grant, f.choose)).rejects.toMatchObject({ name: "SvgSaveError", cause, message: expect.stringMatching(/destination permission denied.*retry/i) });
    expect(disk.size).toBe(0);
  });
});
