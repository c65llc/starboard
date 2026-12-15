// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";
import { createProjectFolder, memoryRecentStore, restoreRecent } from "../../src/host/fsaccess.ts";
import type { ScopeFn } from "../../src/host/host.ts";
import { folder } from "./fake-fs.ts";

const files = { "starboard.yaml": "version: 1\n", ".gitattributes": "*.yaml text eol=lf\n", "docs/flows/screens.yaml": "screens: {}\n" };
const scope: ScopeFn = async () => ({ content: "docs/flows", walk: ["docs/flows"], named: [], read: [], present: [] });

function options(dir = folder("new-app", {})) {
  return { dir, scope, store: memoryRecentStore(), picker: () => Promise.resolve(dir), plan: async () => ({ ...files }) };
}

describe("createProjectFolder", () => {
  it("picks during the user gesture, writes exact starter bytes, opens and remembers the result", async () => {
    const opts = options();
    const calls: string[] = [];
    const pending = createProjectFolder({ ...opts, picker: ({ mode }) => { calls.push(mode); return Promise.resolve(opts.dir); }, plan: async () => { calls.push("plan"); return files; } });
    expect(calls).toEqual(["readwrite"]);
    const result = await pending;
    expect(calls).toEqual(["readwrite", "plan"]);
    expect(result.warning).toBeNull();
    expect(result.host.kind).toBe("fsaccess");
    expect(await result.host.readAll()).toEqual({ "starboard.yaml": files["starboard.yaml"], "docs/flows/screens.yaml": files["docs/flows/screens.yaml"] });
    for (const [path, text] of Object.entries(files)) expect(opts.dir.read(path)).toBe(text);
    expect((await restoreRecent({ store: opts.store }))[0]?.id).toBe(result.host.recentId);
  });

  it.each(["starboard.yaml", ".hidden", "docs/notes.txt"])("refuses an occupied folder including %s before generating or writing", async (path) => {
    const opts = options(folder("occupied", { [path]: "keep" }));
    await expect(createProjectFolder({ ...opts, plan: async () => { throw new Error("must not plan"); } })).rejects.toThrow(/empty folder/);
    expect(opts.dir.files()).toEqual([path]);
    expect(opts.dir.read(path)).toBe("keep");
  });

  it("refuses an empty Git metadata folder", async () => {
    const opts = options(folder(".GIT ", {}));
    await expect(createProjectFolder(opts)).rejects.toThrow(/Git.*Choose/);
    expect(opts.dir.files()).toEqual([]);
  });

  it("treats dialog cancellation as cancellation without generating files", async () => {
    const opts = options();
    await expect(createProjectFolder({ ...opts, picker: async () => { throw new DOMException("cancelled", "AbortError"); } })).rejects.toMatchObject({ name: "AbortError" });
    expect(opts.dir.files()).toEqual([]);
  });

  it("preserves picker and worker failure causes with a recovery step", async () => {
    for (const fault of ["picker", "plan"] as const) {
      const opts = options();
      const cause = new Error(`${fault} unavailable`);
      const broken = { ...opts, [fault]: async () => { throw cause; } };
      await expect(createProjectFolder(broken)).rejects.toMatchObject({ cause, message: expect.stringMatching(/unavailable.*retry/) });
      expect(opts.dir.files()).toEqual([]);
    }
  });

  it("rechecks the folder after the worker returns", async () => {
    const opts = options();
    await expect(createProjectFolder({ ...opts, plan: async () => { opts.dir.put("new-file", "keep"); return files; } })).rejects.toThrow(/empty folder/);
    expect(opts.dir.files()).toEqual(["new-file"]);
  });

  it.each(["../outside", "a/../../outside", ".git/config", "a/.GIT /config", "a\\b", "/absolute", "docs/../x", "a//b"])("refuses unsafe plan path %s before writing", async (path) => {
    const opts = options();
    await expect(createProjectFolder({ ...opts, plan: async () => ({ ...files, [path]: "unsafe" }) })).rejects.toThrow(/starter plan/);
    expect(opts.dir.files()).toEqual([]);
  });

  it("refuses missing config and oversized plans before writing", async () => {
    for (const plan of [{}, { ...files, "large.txt": "x".repeat(2_000_001) }]) {
      const opts = options();
      await expect(createProjectFolder({ ...opts, plan: async () => plan })).rejects.toThrow(/starter plan/);
      expect(opts.dir.files()).toEqual([]);
    }
  });

  it("does not overwrite a file another writer creates while directories are being made", async () => {
    const opts = options();
    const original = opts.dir.getDirectoryHandle.bind(opts.dir);
    opts.dir.getDirectoryHandle = async (name, settings) => {
      const result = await original(name, settings);
      opts.dir.put("docs/flows/screens.yaml", "external");
      return result;
    };
    await expect(createProjectFolder(opts)).rejects.toThrow(/already exists.*Inspect/);
    expect(opts.dir.read("docs/flows/screens.yaml")).toBe("external");
  });

  it("reports the original write failure and warns about partial creation", async () => {
    const opts = options();
    opts.dir.log.failWrite = "screens.yaml";
    await expect(createProjectFolder(opts)).rejects.toThrow(/disk full.*Inspect/);
    expect(opts.dir.files().length).toBeGreaterThan(0);
  });

  it("opens the created project even when remembering it fails, preserving the cause", async () => {
    const result = await createProjectFolder({ ...options(), store: { load: async () => [], save: async () => { throw new Error("IndexedDB unavailable"); } } });
    expect(result.host.name).toBe("new-app");
    expect(result.warning).toMatch(/created.*IndexedDB unavailable.*Open folder/);
  });
});
