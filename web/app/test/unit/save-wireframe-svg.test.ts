// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { Blob as NodeBlob } from "node:buffer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveWireframeSvg } from "../../src/screens/save-wireframe-svg.ts";

const wireframe = { filename: "demo.phone.svg", mimeType: "image/svg+xml" as const, text: '<svg xmlns="http://www.w3.org/2000/svg">雪 &amp; café</svg>\n' };
let blobs: NodeBlob[];
let links: { href: string; download: string; attached: boolean }[];
let revoke: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("Blob", NodeBlob);
  blobs = []; links = [];
  revoke = vi.fn();
  vi.stubGlobal("URL", { createObjectURL: (blob: NodeBlob) => { blobs.push(blob); return "blob:export-fixture"; }, revokeObjectURL: revoke });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function(this: HTMLAnchorElement) {
    links.push({ href: this.href, download: this.download, attached: this.isConnected });
  });
});
afterEach(() => { vi.runOnlyPendingTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren(); });

describe("wireframe SVG save boundary", () => {
  it.each(["memory", "readonly", "fsaccess"] as const)("starts an exact UTF-8 SVG download for a %s host without a project write", async kind => {
    const write = vi.fn();
    const host = { kind, write };
    expect(await saveWireframeSvg(host, wireframe)).toBe("downloaded");
    expect(blobs).toHaveLength(1);
    expect(blobs[0]?.type).toBe("image/svg+xml");
    expect(await blobs[0]?.text()).toBe(wireframe.text);
    expect(links).toEqual([{ href: "blob:export-fixture", download: wireframe.filename, attached: true }]);
    expect(document.querySelector("a")).toBeNull();
    expect(write).not.toHaveBeenCalled();
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:export-fixture");
  });

  it("delegates to the host dialog, including cancellation, without a browser download", async () => {
    const exportSvg = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const host = { kind: "tauri" as const, exportSvg };
    expect(await saveWireframeSvg(host, wireframe)).toBe("saved");
    expect(await saveWireframeSvg(host, wireframe)).toBe("cancelled");
    expect(exportSvg.mock.calls).toEqual([[wireframe.filename, wireframe.text], [wireframe.filename, wireframe.text]]);
    expect(blobs).toEqual([]);
  });

  it.each(["vscode", "tauri"] as const)("reports a missing %s save port with a recovery step", async kind => {
    await expect(saveWireframeSvg({ kind }, wireframe)).rejects.toMatchObject({ name: "WireframeSaveError", message: expect.stringMatching(/save.*reopen/iu) });
    expect(blobs).toEqual([]);
  });

  it("preserves a dialog failure and never falls back to a browser download", async () => {
    const cause = new Error("disk full");
    await expect(saveWireframeSvg({ kind: "tauri", exportSvg: async () => { throw cause; } }, wireframe))
      .rejects.toMatchObject({ name: "WireframeSaveError", cause, message: expect.stringMatching(/disk full.*retry/iu) });
    expect(blobs).toEqual([]);
  });

  it("refuses an invalid host reply instead of reporting a successful save or cancellation", async () => {
    const exportSvg = vi.fn().mockResolvedValue("saved");
    await expect(saveWireframeSvg({ kind: "vscode", exportSvg }, wireframe)).rejects.toMatchObject({ name: "WireframeSaveError", message: expect.stringContaining("Could not confirm") });
    expect(blobs).toEqual([]);
  });

  it("preserves a browser allocation failure without creating a link", async () => {
    const cause = new Error("object URLs unavailable");
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => { throw cause; });
    await expect(saveWireframeSvg({ kind: "memory" }, wireframe)).rejects.toMatchObject({ name: "WireframeSaveError", cause });
    expect(document.querySelector("a")).toBeNull();
    vi.runOnlyPendingTimers();
    expect(revoke).not.toHaveBeenCalled();
  });

  it("removes the anchor and releases its URL even if the browser refuses the click", async () => {
    const cause = new Error("downloads blocked");
    vi.mocked(HTMLAnchorElement.prototype.click).mockImplementation(() => { throw cause; });
    await expect(saveWireframeSvg({ kind: "readonly" }, wireframe)).rejects.toMatchObject({ name: "WireframeSaveError", cause });
    expect(document.querySelector("a")).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:export-fixture");
  });

  it.each(["../demo.svg", "/demo.svg", "demo\\x.svg", ".hidden.svg", "demo.png", "demo:bad.svg", "demo\n.svg"])("refuses unsafe filename %j before any save side effect", async filename => {
    const exportSvg = vi.fn();
    await expect(saveWireframeSvg({ kind: "tauri", exportSvg }, { ...wireframe, filename })).rejects.toMatchObject({ name: "WireframeSaveError" });
    expect(exportSvg).not.toHaveBeenCalled();
    expect(blobs).toEqual([]);
  });
});
