// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { signal } from "@preact/signals";
import type { Files, StarboardCore, Theme } from "@c65llc/starboard-core";
import { describe, expect, it, vi } from "vitest";
import { createWireframeExportController } from "../../src/screens/wireframe-export-controller.ts";
import type { WireframeExportSnapshot } from "../../src/screens/wireframe-export-controller.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fixture() {
  const exportSvg = vi.fn().mockResolvedValue(true);
  const files: Files = Object.freeze({ "docs/screens.yaml": "original source" });
  const initial: WireframeExportSnapshot = { host: { kind: "tauri", exportSvg }, files, target: { kind: "screen", id: "demo.first", formFactor: "phone" } };
  const snapshot = signal<WireframeExportSnapshot | undefined>(initial);
  const notice = signal<string | null>(null);
  const renders: ReturnType<typeof deferred<string>>[] = [];
  const render = vi.fn(() => { const next = deferred<string>(); renders.push(next); return next.promise; });
  const renderWidget = vi.fn(() => { const next = deferred<string>(); renders.push(next); return next.promise; });
  const core: Pick<StarboardCore, "render" | "renderWidget"> = { render, renderWidget };
  const controller = createWireframeExportController({ core, snapshot: () => snapshot.value, notice });
  return { initial, snapshot, notice, core, render, renderWidget, renders, exportSvg, controller };
}
const SVG = '<svg xmlns="http://www.w3.org/2000/svg">exact renderer output 雪</svg>\n';

describe("wireframe export request ownership", () => {
  it("renders the captured document/theme, saves original bytes and reports the selected filename", async () => {
    const f = fixture();
    const theme: Theme = { modes: { appearance: "dark" } };
    f.snapshot.value = { ...f.initial, theme };
    const result = f.controller.run();
    expect(f.controller.busy.value).toBe(true);
    expect(f.render).toHaveBeenCalledExactlyOnceWith(f.initial.files, "demo.first", "phone", undefined, theme);
    f.renders[0]?.resolve(SVG);
    expect(await result).toBe("saved");
    expect(f.exportSvg).toHaveBeenCalledExactlyOnceWith("demo.first.phone.svg", SVG);
    expect(f.notice.value).toBe("Saved demo.first.phone.svg.");
    expect(f.controller.busy.value).toBe(false);
    expect(f.initial.files).toEqual({ "docs/screens.yaml": "original source" });
    f.controller.dispose();
  });

  it.each(["project", "source", "target", "form factor", "theme", "no document"])("never starts a save after %s changes during rendering", async change => {
    const f = fixture();
    const result = f.controller.run();
    const next = { ...f.initial };
    if (change === "project") next.host = { kind: "tauri", exportSvg: vi.fn() };
    if (change === "source") next.files = { ...next.files, "docs/screens.yaml": "newer source" };
    if (change === "target") next.target = { kind: "widget", id: "toolbar" };
    if (change === "form factor") next.target = { kind: "screen", id: "demo.first", formFactor: "tablet" };
    if (change === "theme") next.theme = { modes: { appearance: "dark" } };
    f.snapshot.value = change === "no document" ? undefined : next;
    f.notice.value = "Newer view notice";
    f.renders[0]?.resolve(SVG);
    expect(await result).toBe("discarded");
    expect(f.exportSvg).not.toHaveBeenCalled();
    expect(f.notice.value).toBe("Newer view notice");
    f.controller.dispose();
  });

  it("also discards a response when the user changes away and back to the same snapshot", async () => {
    const f = fixture();
    const result = f.controller.run();
    f.snapshot.value = undefined;
    f.snapshot.value = f.initial;
    f.renders[0]?.resolve(SVG);
    expect(await result).toBe("discarded");
    expect(f.exportSvg).not.toHaveBeenCalled();
    f.controller.dispose();
  });

  it("lets only the newest request save and keeps its busy state when an older response finishes", async () => {
    const f = fixture();
    const older = f.controller.run(); const newer = f.controller.run();
    f.renders[0]?.resolve("older");
    expect(await older).toBe("discarded");
    expect(f.controller.busy.value).toBe(true);
    expect(f.exportSvg).not.toHaveBeenCalled();
    f.renders[1]?.resolve(SVG);
    expect(await newer).toBe("saved");
    expect(f.exportSvg).toHaveBeenCalledExactlyOnceWith("demo.first.phone.svg", SVG);
    f.controller.dispose();
  });

  it("keeps a newer notice even if its text returns to the original value before export completes", async () => {
    const f = fixture(); f.notice.value = "Original notice";
    const result = f.controller.run();
    f.notice.value = "Newer action"; f.notice.value = "Original notice";
    f.renders[0]?.resolve(SVG);
    expect(await result).toBe("saved");
    expect(f.notice.value).toBe("Original notice");
    f.controller.dispose();
  });

  it("treats native cancellation as no notice or error", async () => {
    const f = fixture(); f.notice.value = "Keep this"; f.exportSvg.mockResolvedValue(false);
    const result = f.controller.run(); f.renders[0]?.resolve(SVG);
    expect(await result).toBe("cancelled");
    expect(f.notice.value).toBe("Keep this");
    f.controller.dispose();
  });

  it("reports a current renderer failure with its original cause and next step, without saving", async () => {
    const f = fixture(); const result = f.controller.run();
    f.renders[0]?.reject(new Error("selected document is invalid"));
    expect(await result).toBe("failed");
    expect(f.notice.value).toMatch(/selected document is invalid.*retry Export/iu);
    expect(f.exportSvg).not.toHaveBeenCalled();
    f.controller.dispose();
  });

  it("does not report a superseded error over a newer request", async () => {
    const f = fixture(); const older = f.controller.run(); const newer = f.controller.run();
    f.renders[0]?.reject(new Error("older failure"));
    expect(await older).toBe("discarded");
    expect(f.notice.value).toBeNull();
    f.renders[1]?.resolve(SVG); await newer;
    expect(f.notice.value).toBe("Saved demo.first.phone.svg.");
    f.controller.dispose();
  });

  it("discards late save completion after the project changed", async () => {
    const f = fixture(); const saving = deferred<boolean>(); f.exportSvg.mockReturnValue(saving.promise);
    const result = f.controller.run(); f.renders[0]?.resolve(SVG);
    await vi.waitFor(() => expect(f.exportSvg).toHaveBeenCalledTimes(1));
    f.snapshot.value = undefined; f.notice.value = "Different project";
    saving.resolve(true);
    expect(await result).toBe("discarded");
    expect(f.notice.value).toBe("Different project");
    f.controller.dispose();
  });

  it("renders a whole widget and preserves a current save error", async () => {
    const f = fixture(); f.snapshot.value = { ...f.initial, target: { kind: "widget", id: "toolbar" } };
    f.exportSvg.mockRejectedValue(new Error("disk full"));
    const result = f.controller.run(); f.renders[0]?.resolve(SVG);
    expect(f.renderWidget).toHaveBeenCalledExactlyOnceWith(f.initial.files, "toolbar", undefined);
    expect(await result).toBe("failed");
    expect(f.notice.value).toMatch(/disk full.*retry Export/iu);
    f.controller.dispose();
  });

  it("disposal prevents pending and future requests from saving", async () => {
    const f = fixture(); const result = f.controller.run(); f.controller.dispose(); f.controller.dispose();
    f.renders[0]?.resolve(SVG);
    expect(await result).toBe("discarded"); expect(await f.controller.run()).toBe("discarded");
    expect(f.exportSvg).not.toHaveBeenCalled(); expect(f.controller.busy.value).toBe(false);
  });

  it("an invocation with no document cancels ownership of a pending request", async () => {
    const f = fixture(); const older = f.controller.run(); f.snapshot.value = undefined;
    expect(await f.controller.run()).toBe("discarded"); expect(f.controller.busy.value).toBe(false);
    f.renders[0]?.resolve(SVG); expect(await older).toBe("discarded");
    expect(f.exportSvg).not.toHaveBeenCalled(); f.controller.dispose();
  });

  it("keeps independent controllers independent", async () => {
    const a = fixture(); const b = fixture(); const first = a.controller.run(); const second = b.controller.run();
    a.renders[0]?.resolve(SVG); b.renders[0]?.resolve(SVG);
    expect(await first).toBe("saved"); expect(await second).toBe("saved");
    expect(a.exportSvg).toHaveBeenCalledTimes(1); expect(b.exportSvg).toHaveBeenCalledTimes(1);
    a.controller.dispose(); b.controller.dispose();
  });
});
