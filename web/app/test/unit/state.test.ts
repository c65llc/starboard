// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { EditOp, Files, LintResult, Model } from "@c65llc/starboard-core";
import { describe, expect, it, vi } from "vitest";

import type { Host } from "../../src/host/host.ts";
import { createMemoryHost } from "../../src/host/memory.ts";
import { createState, needsRetry, RELOADED_NOTICE } from "../../src/state.ts";
import type { FileChange } from "../../src/state.ts";
import type { StateCore } from "../../src/state.ts";

const project: Files = {
  "starboard.yaml": "version: 1\n",
  "docs/flows/screens.yaml": "screens: {}\n",
  "docs/flows/flows/a.md": "# A\n",
};

// fakeCore stands in for the worker: an op {op:"set", key: path, value: text}
// writes text to path, and {op:"writeFlowBody", key, value} appends value
// to what files holds at key (so a lost update shows); lint counts the
// files; model is empty.
function fakeCore(log: string[] = []): StateCore {
  return {
    edit(files: Files, ops: EditOp[]) {
      log.push("edit");
      const changed: Record<string, string> = {};
      for (const op of ops) {
        if (op.op === "generate") {
          log.push("generate");
          continue;
        }
        const key = op.key ?? "";
        changed[key] = op.op === "writeFlowBody" ? (changed[key] ?? files[key] ?? "") + String(op.value) : String(op.value);
      }
      return Promise.resolve({ files: changed, diagnostics: [] });
    },
    lint(files: Files): Promise<LintResult> {
      log.push("lint");
      return Promise.resolve({ diagnostics: [], errors: 0, warnings: Object.keys(files).length, passed: true });
    },
    model(): Promise<Model> {
      log.push("model");
      return Promise.resolve({ screens: [], flows: [], areas: [], idPattern: "", refPattern: "", flowIdPattern: "", flowKeys: [], kinds: [], presentations: [], widgets: [], styleRoles: [], kindInfo: [] });
    },
    linkWidget: async () => ({files: {}, diagnostics: []}),
    fix(files: Files) {
      log.push("fix");
      // Formats screens.yaml (appends "# fixed") and removes a generated page.
      const reg = "docs/flows/screens.yaml";
      return Promise.resolve({
        write: { [reg]: `${files[reg] ?? ""}# fixed\n` },
        remove: Object.keys(files).filter((p) => p.startsWith("docs/flows/generated/")),
      });
    },
    format(files: Files) {
      log.push("format");
      // Formats screens.yaml (appends "# formatted"); flows/a.md is already canonical.
      const reg = "docs/flows/screens.yaml";
      return Promise.resolve({ [reg]: `${files[reg] ?? ""}# formatted\n`, "docs/flows/flows/a.md": files["docs/flows/flows/a.md"] ?? "" });
    },
    generate() {
      log.push("generate");
      return Promise.resolve({ "docs/flows/generated/app-map.md": "# Map\n" });
    },
  };
}

/** spy wraps a host and logs stat and write calls in order. */
function spy(host: Host, log: string[]): Host {
  return {
    kind: host.kind,
    name: host.name,
    canWrite: host.canWrite,
    readAll: () => {
      log.push("readAll");
      return host.readAll();
    },
    stat: (path) => {
      log.push(`stat ${path}`);
      return host.stat(path);
    },
    write: (changes) => {
      log.push(`write ${Object.keys(changes).join(",")}`);
      return host.write(changes);
    },
  };
}

const setOp = (path: string, value: string): EditOp => ({ op: "set", key: path, value });
const appendOp = (path: string, value: string): EditOp => ({ op: "writeFlowBody", key: path, value });

/** gated wraps a host so each write waits for release(); writes counts them. */
function gated(host: Host) {
  let open: () => void = () => undefined;
  let gate = Promise.resolve();
  const state = { writes: 0, afterWrite: (): void => undefined };
  const close = () => {
    gate = new Promise<void>((resolve) => (open = resolve));
  };
  const wrapped: Host = {
    kind: host.kind,
    name: host.name,
    canWrite: host.canWrite,
    readAll: () => host.readAll(),
    stat: (path) => host.stat(path),
    write: async (changes) => {
      state.writes++;
      await gate;
      await host.write(changes);
      state.afterWrite();
    },
  };
  return { host: wrapped, close, release: () => open(), state };
}

/** settle lets every queued microtask and timer-free promise run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("open", () => {
  it("exposes a catalog model only for the current checkout, even when the new model fails", async () => {
    const core = fakeCore();
    const original = await core.model(project);
    const recovered = { ...original };
    let rejectModel: (reason: Error) => void = () => undefined;
    const pendingModel = new Promise<Model>((_resolve, reject) => { rejectModel = reject; });
    const state = createState({ ...core, model: (files) => {
      const marker = files["catalog-marker"];
      return marker === "blocked" ? pendingModel : Promise.resolve(marker === "recovered" ? recovered : original);
    } });
    const first = createMemoryHost(project, { name: "first" });
    const second = createMemoryHost({ ...project, "catalog-marker": "blocked" }, { name: "second" });
    await state.open(first);
    expect(state.currentModel.value).toBe(original);

    const changing = state.open(second);
    await settle();
    expect(state.host.value).toBe(second);
    expect(state.model.value).toBe(original);
    expect(state.currentModel.value).toBeNull();
    rejectModel(new Error("the new checkout is unreadable"));
    await expect(changing).rejects.toThrow("the new checkout is unreadable");
    expect(state.currentModel.value).toBeNull();

    await state.open(createMemoryHost({ ...project, "catalog-marker": "recovered" }, { name: "third" }));
    expect(state.currentModel.value).toBe(recovered);
    state.close();
    expect(state.currentModel.value).toBeNull();
  });

  it("reads the host and lints and models what it read", async () => {
    const state = createState(fakeCore());
    await state.open(createMemoryHost(project, { name: "travel-app" }));
    expect(state.host.value?.name).toBe("travel-app");
    expect(state.files.value).toEqual(project);
    expect(state.lint.value?.warnings).toBe(3);
    expect(state.model.value).toEqual({ screens: [], flows: [], areas: [], idPattern: "", refPattern: "", flowIdPattern: "", flowKeys: [], kinds: [], presentations: [], widgets: [], styleRoles: [], kindInfo: [] });
    expect(state.notice.value).toBeNull();
  });

  it("keeps the newer project when an older open finishes last", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const slow = createMemoryHost(project, { name: "slow" });
    const slowHost: Host = {
      kind: "memory",
      name: "slow",
      canWrite: true,
      readAll: async () => {
        await gate;
        return slow.readAll();
      },
      stat: (path) => slow.stat(path),
      write: (changes) => slow.write(changes),
    };
    const state = createState(fakeCore());
    const first = state.open(slowHost);
    await state.open(createMemoryHost({ "starboard.yaml": "version: 1\n" }, { name: "fast" }));
    release();
    await first;
    expect(state.host.value?.name).toBe("fast");
    expect(Object.keys(state.files.value)).toEqual(["starboard.yaml"]);
  });
});

describe("applyEdit", () => {
  it("writes the generated pages an edit makes stale with it, and removes the obsolete ones", async () => {
    const asked: EditOp[][] = [];
    const core: StateCore = {
      ...fakeCore(),
      edit: (_files, ops) => {
        asked.push(ops);
        return Promise.resolve({ files: { "docs/flows/generated/app-map.md": "# New map\n" }, removed: ["docs/flows/generated/old.md"], diagnostics: [] });
      },
    };
    const state = createState(core);
    await state.open(createMemoryHost({ ...project, "docs/flows/generated/old.md": "# Old\n" }, { name: "p" }));
    const heard: FileChange[] = [];
    expect(await state.applyEdit([{ op: "addScreen" }], (c) => heard.push(c))).toBe("saved");
    expect(asked).toEqual([[{ op: "addScreen" }, { op: "generate" }]]);
    expect(state.files.value["docs/flows/generated/app-map.md"]).toBe("# New map\n");
    expect(state.files.value).not.toHaveProperty(["docs/flows/generated/old.md"]);
    expect(heard[0]?.after).toEqual({ "docs/flows/generated/app-map.md": "# New map\n", "docs/flows/generated/old.md": null });
  });

  it("edits through core, sets files, stats each file, then writes", async () => {
    const log: string[] = [];
    const host = createMemoryHost(project, { name: "p" });
    const state = createState(fakeCore(log));
    await state.open(spy(host, log));
    log.length = 0;

    const result = await state.applyEdit([setOp("docs/flows/screens.yaml", "screens: {a: 1}\n")]);
    expect(result).toBe("saved");
    const firstWrite = log.findIndex((l) => l.startsWith("write"));
    expect(log.slice(0, firstWrite + 1)).toEqual(["edit", "generate", "stat docs/flows/screens.yaml", "write docs/flows/screens.yaml"]);
    expect(state.files.value["docs/flows/screens.yaml"]).toBe("screens: {a: 1}\n");
    expect((await host.readAll())["docs/flows/screens.yaml"]).toBe("screens: {a: 1}\n");
    expect(state.dirty.value.size).toBe(0);
  });

  it("reloads instead of writing when a file changed on disk since it was read", async () => {
    const log: string[] = [];
    const host = createMemoryHost(project, { name: "p" });
    const state = createState(fakeCore(log));
    await state.open(spy(host, log));
    host.put("docs/flows/screens.yaml", "screens: {fromAgent: 1}\n"); // an agent or editor wrote it
    log.length = 0;

    const result = await state.applyEdit([setOp("docs/flows/screens.yaml", "screens: {mine: 1}\n")]);
    expect(result).toBe("reloaded");
    expect(log.some((l) => l.startsWith("write"))).toBe(false);
    expect(state.files.value["docs/flows/screens.yaml"]).toBe("screens: {fromAgent: 1}\n");
    expect(state.notice.value).toBe(RELOADED_NOTICE);
    expect(RELOADED_NOTICE).toBe("Reloaded: changed on disk");
    expect((await host.readAll())["docs/flows/screens.yaml"]).toBe("screens: {fromAgent: 1}\n");

    // After the reload, the next edit is based on the new contents and saves.
    expect(await state.applyEdit([setOp("docs/flows/screens.yaml", "screens: {both: 1}\n")])).toBe("saved");
    expect((await host.readAll())["docs/flows/screens.yaml"]).toBe("screens: {both: 1}\n");
  });

  it("treats a file deleted on disk as changed", async () => {
    const host = createMemoryHost(project, { name: "p" });
    const state = createState(fakeCore());
    await state.open(host);
    host.remove("docs/flows/flows/a.md");
    expect(await state.applyEdit([setOp("docs/flows/flows/a.md", "# A2\n")])).toBe("reloaded");
    expect(state.files.value).not.toHaveProperty("docs/flows/flows/a.md");
  });

  it("writes a new file that is still absent on disk", async () => {
    const host = createMemoryHost(project, { name: "p" });
    const state = createState(fakeCore());
    await state.open(host);
    expect(await state.applyEdit([setOp("docs/flows/flows/b.md", "# B\n")])).toBe("saved");
    expect((await host.readAll())["docs/flows/flows/b.md"]).toBe("# B\n");
  });

  it("on a view-only host, keeps the change pending and dirty", async () => {
    const host = createMemoryHost(project, { name: "p", canWrite: false });
    const state = createState(fakeCore());
    await state.open(host);
    expect(await state.applyEdit([setOp("docs/flows/screens.yaml", "x\n")])).toBe("pending");
    expect([...state.dirty.value]).toEqual(["docs/flows/screens.yaml"]);
    expect(state.files.value["docs/flows/screens.yaml"]).toBe("x\n");
  });

  it("checkDisk reloads when anything read has changed, and says so", async () => {
    const host = createMemoryHost(project, { name: "p" });
    const state = createState(fakeCore());
    await state.open(host);
    expect(await state.checkDisk()).toBe(false);
    host.put("docs/flows/flows/a.md", "# Changed\n");
    expect(await state.checkDisk()).toBe(true);
    expect(state.files.value["docs/flows/flows/a.md"]).toBe("# Changed\n");
    expect(state.notice.value).toBe(RELOADED_NOTICE);
  });

  it("reads counts each fresh read of the host (open, reload), not saves", async () => {
    const host = createMemoryHost(project, { name: "p" });
    const state = createState(fakeCore());
    expect(state.reads.value).toBe(0);
    await state.open(host);
    expect(state.reads.value).toBe(1);
    expect(await state.applyEdit([setOp("docs/flows/flows/a.md", "# B\n")])).toBe("saved");
    expect(state.reads.value).toBe(1);
    host.put("docs/flows/flows/a.md", "# C\n");
    await state.checkDisk();
    expect(state.reads.value).toBe(2);
  });
});

describe("serialised saves", () => {
  it("two edits on one path and a focus check right after a write: no reload, both saved", async () => {
    const mem = createMemoryHost(project, { name: "p" });
    const g = gated(mem);
    const state = createState(fakeCore());
    await state.open(g.host);
    // Window focus arrives the moment the first write lands, before the
    // app has re-stamped the file.
    let focus: Promise<boolean> | undefined;
    g.state.afterWrite = () => {
      focus ??= state.checkDisk();
    };
    g.close();
    const first = state.applyEdit([appendOp("docs/flows/flows/a.md", "one\n")]);
    const second = state.applyEdit([appendOp("docs/flows/flows/a.md", "two\n")]);
    await settle();
    g.release();
    expect(await first).toBe("saved");
    expect(await second).toBe("saved");
    expect(await focus).toBe(false);
    expect(state.notice.value).toBeNull();
    expect((await mem.readAll())["docs/flows/flows/a.md"]).toBe("# A\none\ntwo\n");
    expect(state.files.value["docs/flows/flows/a.md"]).toBe("# A\none\ntwo\n");
    expect(state.dirty.value.size).toBe(0);
  });

  it("an edit that finishes after another project opened leaves the new project alone", async () => {
    const one = gated(createMemoryHost(project, { name: "one" }));
    const two = createMemoryHost({ "starboard.yaml": "version: 1\n", "docs/flows/flows/a.md": "# Two\n" }, { name: "two" });
    const state = createState(fakeCore());
    await state.open(one.host);
    one.close();
    const edit = state.applyEdit([setOp("docs/flows/flows/a.md", "# One edited\n")]);
    await settle();
    await state.open(two);
    one.release();
    expect(await edit).toBe("discarded");
    expect(state.host.value?.name).toBe("two");
    expect(state.files.value["docs/flows/flows/a.md"]).toBe("# Two\n");
    expect(state.dirty.value.size).toBe(0);
    // two's stamps are its own: an edit there saves rather than reloading.
    expect(await state.applyEdit([setOp("docs/flows/flows/a.md", "# Two edited\n")])).toBe("saved");
    expect((await two.readAll())["docs/flows/flows/a.md"]).toBe("# Two edited\n");
  });
});

describe("a write that fails", () => {
  it("keeps the edit unsaved and dirty, says so, and saves it on retry", async () => {
    const mem = createMemoryHost(project, { name: "p" });
    let failing = true;
    const host: Host = {
      kind: "memory",
      name: "p",
      canWrite: true,
      readAll: () => mem.readAll(),
      stat: (path) => mem.stat(path),
      write: (changes) => (failing ? Promise.reject(new Error("The folder is no longer allowed.")) : mem.write(changes)),
    };
    const state = createState(fakeCore());
    await state.open(host);
    expect(await state.applyEdit([setOp("docs/flows/screens.yaml", "screens: {a: 1}\n")])).toBe("failed");
    expect(state.notice.value).toMatch(/^Not saved: The folder is no longer allowed\./);
    expect(state.files.value["docs/flows/screens.yaml"]).toBe("screens: {a: 1}\n");
    expect([...state.dirty.value]).toEqual(["docs/flows/screens.yaml"]);
    expect((await mem.readAll())["docs/flows/screens.yaml"]).toBe("screens: {}\n");

    failing = false;
    expect(await state.retrySave()).toBe("saved");
    expect((await mem.readAll())["docs/flows/screens.yaml"]).toBe("screens: {a: 1}\n");
    expect(state.dirty.value.size).toBe(0);
    expect(state.notice.value).toBeNull();
  });

  it("the next edit carries the unsaved change with it", async () => {
    const mem = createMemoryHost(project, { name: "p" });
    let failing = true;
    const host: Host = {
      kind: "memory",
      name: "p",
      canWrite: true,
      readAll: () => mem.readAll(),
      stat: (path) => mem.stat(path),
      write: (changes) => (failing ? Promise.reject(new Error("denied")) : mem.write(changes)),
    };
    const state = createState(fakeCore());
    await state.open(host);
    await state.applyEdit([setOp("docs/flows/screens.yaml", "s1\n")]);
    failing = false;
    expect(await state.applyEdit([setOp("docs/flows/flows/a.md", "# A2\n")])).toBe("saved");
    const disk = await mem.readAll();
    expect(disk["docs/flows/screens.yaml"]).toBe("s1\n");
    expect(disk["docs/flows/flows/a.md"]).toBe("# A2\n");
    expect(state.dirty.value.size).toBe(0);
  });
});

/** slowRead wraps a host so its readAll waits for release(). */
function slowRead(host: Host) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const wrapped: Host = { ...host, kind: host.kind, name: host.name, canWrite: host.canWrite,
    readAll: async () => {
      await gate;
      return host.readAll();
    },
    stat: (path) => host.stat(path),
    write: (changes) => host.write(changes),
  };
  return { host: wrapped, release };
}

describe("open while a check or reload is queued", () => {
  it("a focus check queued behind a save does not reload the old project over a new open", async () => {
    const one = createMemoryHost(project, { name: "one" });
    const two = slowRead(createMemoryHost({ ...project, "docs/flows/flows/a.md": "# Two\n" }, { name: "two" }));
    const g = gated(one);
    const state = createState(fakeCore());
    await state.open(g.host);
    g.close();
    const saving = state.applyEdit([setOp("docs/flows/flows/a.md", "# A1\n")]);
    await settle();
    one.put("docs/flows/screens.yaml", "screens: {outside: 1}\n"); // the check would reload one
    const check = state.checkDisk();
    const opening = state.open(two.host);
    g.release();
    await settle(); // the save and the check run while two is still being read
    two.release();
    await Promise.all([saving, check, opening]);
    await settle();
    expect(state.host.value?.name).toBe("two");
    expect(state.files.value["docs/flows/flows/a.md"]).toBe("# Two\n");
    expect(state.notice.value).toBeNull();
  });

  it("a reload queued behind a save does not replace a newer open", async () => {
    const one = createMemoryHost(project, { name: "one" });
    const two = createMemoryHost({ ...project, "docs/flows/flows/a.md": "# Two\n" }, { name: "two" });
    const g = gated(one);
    const state = createState(fakeCore());
    await state.open(g.host);
    g.close();
    const saving = state.applyEdit([setOp("docs/flows/flows/a.md", "# A1\n")]);
    await settle();
    const reloading = state.reload();
    const opening = state.open(two);
    g.release();
    await Promise.all([saving, reloading, opening]);
    await settle();
    expect(state.host.value?.name).toBe("two");
    expect(state.files.value["docs/flows/flows/a.md"]).toBe("# Two\n");
    expect(state.notice.value).toBeNull();
  });
});

describe("selection and close", () => {
  it("close forgets the project", async () => {
    const state = createState(fakeCore());
    await state.open(createMemoryHost(project, { name: "p" }));
    state.selection.value = { screen: "trip.timeline" };
    state.close();
    expect(state.host.value).toBeNull();
    expect(state.files.value).toEqual({});
    expect(state.selection.value).toEqual({});
  });
});

describe("applyChanges", () => {
  it("writes the texts given, without core's edit, and relints", async () => {
    const log: string[] = [];
    const host = createMemoryHost(project, { name: "p" });
    const state = createState(fakeCore(log));
    await state.open(host);
    log.length = 0;
    const result = await state.applyChanges({ "docs/flows/screens.yaml": "screens: [\n" });
    expect(result).toBe("saved");
    expect(log).not.toContain("edit");
    expect(log).toContain("lint");
    expect((await host.readAll())["docs/flows/screens.yaml"]).toBe("screens: [\n");
    expect(state.files.value["docs/flows/screens.yaml"]).toBe("screens: [\n");
    expect(state.dirty.value.size).toBe(0);
  });

  it("reloads instead of writing when the file changed on disk", async () => {
    const host = createMemoryHost(project, { name: "p" });
    const state = createState(fakeCore());
    await state.open(host);
    host.put("docs/flows/screens.yaml", "screens: {outside: 1}\n");
    expect(await state.applyChanges({ "docs/flows/screens.yaml": "mine\n" })).toBe("reloaded");
    expect((await host.readAll())["docs/flows/screens.yaml"]).toBe("screens: {outside: 1}\n");
  });
});

describe("applyFormat and applyGenerate", () => {
  it("writes only the files fmt changes, as one change", async () => {
    const log: string[] = [];
    const host = createMemoryHost(project, { name: "p" });
    const state = createState(fakeCore(log));
    await state.open(spy(host, log));
    log.length = 0;
    expect(await state.applyFormat()).toBe("saved");
    expect(log.filter((l) => l.startsWith("write"))).toEqual(["write docs/flows/screens.yaml"]);
    expect((await host.readAll())["docs/flows/screens.yaml"]).toBe("screens: {}\n# formatted\n");
  });

  it("writes only the generated pages that differ", async () => {
    const log: string[] = [];
    const host = createMemoryHost(project, { name: "p" });
    const state = createState(fakeCore(log));
    await state.open(spy(host, log));
    log.length = 0;
    expect(await state.applyGenerate()).toBe("saved");
    expect(log.filter((l) => l.startsWith("write"))).toEqual(["write docs/flows/generated/app-map.md"]);
    expect((await host.readAll())["docs/flows/generated/app-map.md"]).toBe("# Map\n");
  });
});

describe("applyFix", () => {
  it("writes core.fix's files and removes its generated pages, as one change", async () => {
    const files = { ...project, "docs/flows/generated/old.md": "old\n" };
    const log: string[] = [];
    const host = createMemoryHost(files, { name: "p" });
    const state = createState(fakeCore(log));
    await state.open(spy(host, log));
    log.length = 0;
    expect(await state.applyFix()).toBe("saved");
    expect(log.filter((l) => l.startsWith("write"))).toEqual(["write docs/flows/screens.yaml,docs/flows/generated/old.md"]);
    const now = await host.readAll();
    expect(now["docs/flows/screens.yaml"]).toBe("screens: {}\n# fixed\n");
    expect(now).not.toHaveProperty("docs/flows/generated/old.md");
    expect(state.files.value).not.toHaveProperty("docs/flows/generated/old.md");
  });

  it("runs after a save in progress, on the files that save wrote", async () => {
    const host = createMemoryHost(project, { name: "p" });
    const state = createState(fakeCore());
    await state.open(host);
    const edit = state.applyEdit([setOp("docs/flows/screens.yaml", "screens: {a: 1}\n")]);
    const fix = state.applyFix();
    expect(await edit).toBe("saved");
    expect(await fix).toBe("saved");
    expect((await host.readAll())["docs/flows/screens.yaml"]).toBe("screens: {a: 1}\n# fixed\n");
  });
});

/** flaky wraps a memory host whose stat and write fail while the flags say so. */
function flaky(mem: ReturnType<typeof createMemoryHost>) {
  const flags = { statFails: false, writeFailsAfter: -1 };
  const host: Host = {
    kind: "memory",
    name: mem.name,
    canWrite: true,
    readAll: () => mem.readAll(),
    stat: (path) =>
      flags.statFails ? Promise.reject(new DOMException("The request is not allowed.", "NotAllowedError")) : mem.stat(path),
    write: async (changes) => {
      if (flags.writeFailsAfter < 0) return mem.write(changes);
      // Writes file by file, as the fsaccess host does, failing part way.
      let n = 0;
      for (const [path, text] of Object.entries(changes)) {
        if (n++ === flags.writeFailsAfter) throw new Error("The disk is full.");
        await mem.write({ [path]: text });
      }
    },
  };
  return { host, flags };
}

describe("a save that fails before or after the write", () => {
  it("a stat that throws before the write keeps the edit unsaved, says so, and saves it on retry", async () => {
    const mem = createMemoryHost(project, { name: "p" });
    const { host, flags } = flaky(mem);
    const state = createState(fakeCore());
    await state.open(host);
    flags.statFails = true;
    expect(await state.applyEdit([setOp("docs/flows/screens.yaml", "screens: {a: 1}\n")])).toBe("failed");
    expect(state.notice.value).toMatch(/^Not saved: The request is not allowed\./);
    expect([...state.dirty.value]).toEqual(["docs/flows/screens.yaml"]);

    flags.statFails = false;
    // A later edit to another file carries the kept one with it.
    expect(await state.applyEdit([setOp("docs/flows/flows/a.md", "# A2\n")])).toBe("saved");
    const disk = await mem.readAll();
    expect(disk["docs/flows/screens.yaml"]).toBe("screens: {a: 1}\n");
    expect(disk["docs/flows/flows/a.md"]).toBe("# A2\n");
    expect(state.dirty.value.size).toBe(0);
    expect(state.notice.value).toBeNull();
  });

  it("a stat that throws after the write lands in the failed path, and retry saves without a reload", async () => {
    const mem = createMemoryHost(project, { name: "p" });
    const { host, flags } = flaky(mem);
    const state = createState(fakeCore());
    await state.open(host);
    const write = host.write;
    host.write = async (changes) => {
      await write(changes);
      flags.statFails = true; // access is revoked right after the write
    };
    expect(await state.applyEdit([setOp("docs/flows/screens.yaml", "screens: {a: 1}\n")])).toBe("failed");
    // The write landed: the notice says so, not "Not saved", and still offers Save again.
    expect(state.notice.value).toMatch(/^Saved, not confirmed: The request is not allowed\./);
    expect(needsRetry(state.notice.value)).toBe(true);
    host.write = write;
    flags.statFails = false;
    expect(await state.retrySave()).toBe("saved");
    expect(state.notice.value).toBeNull();
    expect((await mem.readAll())["docs/flows/screens.yaml"]).toBe("screens: {a: 1}\n");
  });

  it("after a failed post-write stat, an outside edit before the retry is reloaded, not overwritten", async () => {
    const mem = createMemoryHost(project, { name: "p" });
    const { host, flags } = flaky(mem);
    const state = createState(fakeCore());
    await state.open(host);
    const write = host.write;
    host.write = async (changes) => {
      await write(changes);
      flags.statFails = true;
    };
    expect(await state.applyEdit([setOp("docs/flows/screens.yaml", "screens: {a: 1}\n")])).toBe("failed");
    host.write = write;
    flags.statFails = false;
    mem.put("docs/flows/screens.yaml", "screens: {outside: 1}\n"); // minutes later, before the reconnect
    expect(await state.retrySave()).toBe("reloaded");
    expect(state.notice.value).toBe(RELOADED_NOTICE);
    expect((await mem.readAll())["docs/flows/screens.yaml"]).toBe("screens: {outside: 1}\n");
    expect(state.files.value["docs/flows/screens.yaml"]).toBe("screens: {outside: 1}\n");
  });

  it("after a failed post-write stat, the focus check also sees an outside edit", async () => {
    const mem = createMemoryHost(project, { name: "p" });
    const { host, flags } = flaky(mem);
    const state = createState(fakeCore());
    await state.open(host);
    const write = host.write;
    host.write = async (changes) => {
      await write(changes);
      flags.statFails = true;
    };
    expect(await state.applyEdit([setOp("docs/flows/screens.yaml", "screens: {a: 1}\n")])).toBe("failed");
    host.write = write;
    flags.statFails = false;
    expect(await state.checkDisk()).toBe(false); // the app's own write, read back: not a change
    mem.put("docs/flows/screens.yaml", "screens: {outside: 1}\n");
    expect(await state.checkDisk()).toBe(true);
    expect(state.files.value["docs/flows/screens.yaml"]).toBe("screens: {outside: 1}\n");
  });

  it("a write that fails part way leaves what landed unverified, so retry reads it back and writes the rest", async () => {
    const files = { ...project, "docs/flows/generated/old.md": "old\n" };
    const mem = createMemoryHost(files, { name: "p" });
    const { host, flags } = flaky(mem);
    const state = createState(fakeCore());
    await state.open(host);
    flags.writeFailsAfter = 1; // screens.yaml lands, the deletion does not
    expect(await state.applyFix()).toBe("failed");
    expect((await mem.readAll())["docs/flows/screens.yaml"]).toBe("screens: {}\n# fixed\n");
    expect(await mem.readAll()).toHaveProperty("docs/flows/generated/old.md");

    flags.writeFailsAfter = -1;
    expect(await state.retrySave()).toBe("saved");
    expect(state.notice.value).toBeNull();
    expect(await mem.readAll()).not.toHaveProperty("docs/flows/generated/old.md");
  });

  it("a write that fails part way, then an outside edit to a file that landed: retry reloads", async () => {
    const files = { ...project, "docs/flows/generated/old.md": "old\n" };
    const mem = createMemoryHost(files, { name: "p" });
    const { host, flags } = flaky(mem);
    const state = createState(fakeCore());
    await state.open(host);
    flags.writeFailsAfter = 1; // screens.yaml lands, the deletion does not
    expect(await state.applyFix()).toBe("failed");
    expect(state.notice.value).toMatch(/^Not saved: The disk is full\./);
    flags.writeFailsAfter = -1;
    mem.put("docs/flows/screens.yaml", "screens: {outside: 1}\n");
    expect(await state.retrySave()).toBe("reloaded");
    expect((await mem.readAll())["docs/flows/screens.yaml"]).toBe("screens: {outside: 1}\n");
    expect(await mem.readAll()).toHaveProperty("docs/flows/generated/old.md");
  });

  it("reads back only the unverified file, when the host can read one file", async () => {
    const log: string[] = [];
    const mem = createMemoryHost(project, { name: "p" });
    const { host, flags } = flaky(mem);
    const watched = spy(host, log);
    watched.read = (path) => {
      log.push(`read ${path}`);
      return mem.read(path);
    };
    const state = createState(fakeCore());
    await state.open(watched);
    const write = host.write;
    host.write = async (changes) => {
      await write(changes);
      flags.statFails = true;
    };
    expect(await state.applyEdit([setOp("docs/flows/screens.yaml", "screens: {a: 1}\n")])).toBe("failed");
    host.write = write;
    flags.statFails = false;
    log.length = 0;
    expect(await state.retrySave()).toBe("saved");
    expect(log).toContain("read docs/flows/screens.yaml");
    expect(log).not.toContain("readAll");
  });

  it("checkDisk never rejects: a stat that throws becomes a notice", async () => {
    const mem = createMemoryHost(project, { name: "p" });
    const { host, flags } = flaky(mem);
    const state = createState(fakeCore());
    await state.open(host);
    flags.statFails = true;
    expect(await state.checkDisk()).toBe(false);
    expect(state.notice.value).toMatch(/^Could not check the files on disk: The request is not allowed\./);
  });
});

describe("empty files", () => {
  it("an empty file filled on disk by someone else is reloaded, not overwritten", async () => {
    const mem = createMemoryHost({ ...project, "docs/flows/flows/empty.md": "" }, { name: "p" });
    const state = createState(fakeCore());
    await state.open(mem);
    mem.put("docs/flows/flows/empty.md", "# Someone else's\n");
    expect(await state.applyEdit([setOp("docs/flows/flows/empty.md", "# Mine\n")])).toBe("reloaded");
    expect((await mem.readAll())["docs/flows/flows/empty.md"]).toBe("# Someone else's\n");
  });

  it("files a host lists by name only are not stamped", async () => {
    const log: string[] = [];
    const mem = createMemoryHost({ ...project, "app/HomeView.swift": "" }, { name: "p" });
    const host = spy(mem, log);
    host.listedOnly = () => new Set(["app/HomeView.swift"]);
    const state = createState(fakeCore());
    await state.open(host);
    expect(log).not.toContain("stat app/HomeView.swift");
    expect(log).toContain("stat docs/flows/screens.yaml");
  });
});

describe("onChange", () => {
  it("hears each changed path's text before and after, null when absent", async () => {
    const state = createState(fakeCore());
    await state.open(createMemoryHost({ ...project, "docs/flows/generated/old.md": "# Old\n" }, { name: "p" }));
    const heard: FileChange[] = [];
    const outcome = await state.applyEdit(
      [setOp("docs/flows/screens.yaml", "screens: {a: 1}\n"), setOp("docs/flows/new.md", "# New\n")],
      (c) => heard.push(c),
    );
    expect(outcome).toBe("saved");
    expect(heard).toEqual([
      {
        before: { "docs/flows/screens.yaml": "screens: {}\n", "docs/flows/new.md": null },
        after: { "docs/flows/screens.yaml": "screens: {a: 1}\n", "docs/flows/new.md": "# New\n" },
      },
    ]);
  });

  it("applyChanges reports a deletion as null after", async () => {
    const gen = "docs/flows/generated/a.md";
    const state = createState(fakeCore());
    await state.open(createMemoryHost({ ...project, [gen]: "# gen\n" }, { name: "p" }));
    const heard: FileChange[] = [];
    expect(await state.applyChanges({ [gen]: null }, (c) => heard.push(c))).toBe("saved");
    expect(heard).toEqual([{ before: { [gen]: "# gen\n" }, after: { [gen]: null } }]);
  });

  it("is called for a failed save that left the change in memory, not for a discarded one", async () => {
    const mem = createMemoryHost(project, { name: "p" });
    const { host, flags } = flaky(mem);
    const state = createState(fakeCore());
    await state.open(host);
    const heard: FileChange[] = [];
    flags.statFails = true;
    expect(await state.applyEdit([setOp("docs/flows/screens.yaml", "x\n")], (c) => heard.push(c))).toBe("failed");
    flags.statFails = false;
    expect(state.files.value["docs/flows/screens.yaml"]).toBe("x\n");
    expect(heard).toEqual([{ before: { "docs/flows/screens.yaml": expect.any(String) }, after: { "docs/flows/screens.yaml": "x\n" } }]);
    heard.length = 0;

    const pending = state.applyEdit([setOp("docs/flows/screens.yaml", "y\n")], (c) => heard.push(c));
    await state.open(createMemoryHost(project, { name: "q" }));
    expect(await pending).toBe("discarded");
    expect(heard).toEqual([]);
  });
});

describe("widget token linking", () => {
  it("links through the queued source and records exact before/after files", async () => {
    const source = "docs/flows/screens.yaml";
    const linkWidget = vi.fn(async (files: Files, widget: string) => ({files: {[source]: `${files[source]}# linked ${widget}\n`}, diagnostics: []}));
    const state = createState({...fakeCore(), linkWidget});
    const host = createMemoryHost(project, {name: "token link"});
    await state.open(host);
    const changes: FileChange[] = [];
    expect(await state.applyLinkWidget("price-card", change => changes.push(change))).toBe("saved");
    expect(linkWidget).toHaveBeenCalledWith(project, "price-card");
    expect(changes).toEqual([{before: {[source]: project[source]}, after: {[source]: `${project[source]}# linked price-card\n`}}]);
    expect((await host.readAll())[source]).toContain("# linked price-card");
  });

  it("preserves the original refusal without writing source", async () => {
    const cause = new Error("No declared tokens for price-card; declare them and rebuild the design system.");
    const state = createState({...fakeCore(), linkWidget: vi.fn().mockRejectedValue(cause)});
    const host = createMemoryHost(project, {name: "token link"});
    await state.open(host);
    await expect(state.applyLinkWidget("price-card")).rejects.toBe(cause);
    expect((await host.readAll())).toEqual(project);
  });

  it("discards a link completed after another project opens", async () => {
    let resolve!: (value: {files: Files; diagnostics: []}) => void;
    const result = new Promise<{files: Files; diagnostics: []}>(done => {resolve = done;});
    const state = createState({...fakeCore(), linkWidget: vi.fn(() => result)});
    const first = createMemoryHost(project, {name: "token link"});
    await state.open(first);
    const link = state.applyLinkWidget("price-card");
    await settle();
    const newer = {...project, "docs/flows/screens.yaml": "screens: {newer: {}}\n"};
    await state.open(createMemoryHost(newer, {name: "newer"}));
    resolve({files: {"docs/flows/screens.yaml": "late link"}, diagnostics: []});
    expect(await link).toBe("discarded");
    expect(state.files.value).toEqual(newer);
    expect((await first.readAll())).toEqual(project);
  });
});

it("keeps linked tokens for download on a view-only host without changing its source", async () => {
  const source = "docs/flows/screens.yaml";
  const state = createState({...fakeCore(), linkWidget: vi.fn(async () => ({files: {[source]: "linked for download"}, diagnostics: []}))});
  const host = createMemoryHost(project, {name: "view only", canWrite: false});
  await state.open(host);
  expect(await state.applyLinkWidget("price-card")).toBe("pending");
  expect(state.files.value[source]).toBe("linked for download");
  expect(state.dirty.value.has(source)).toBe(true);
  expect(await host.readAll()).toEqual(project);
});

describe("serialized external project operations", () => {
  it("reloads native writes before queued edits, discarding the older edit snapshot", async () => {
    const state = createState(fakeCore());
    const host = createMemoryHost(project, { name: "external" });
    await state.open(host);
    let release: () => void = () => undefined;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    const operation = state.runExternal(state.files.value, true, async () => {
      await wait;
      host.put("docs/flows/screens.yaml", "native contents");
      return "done";
    });
    const olderEdit = state.applyEdit([setOp("docs/flows/screens.yaml", "older edit")]);
    release();
    expect(await operation).toEqual({ kind: "completed", value: "done" });
    expect(await olderEdit).toBe("discarded");
    expect(state.files.value["docs/flows/screens.yaml"]).toBe("native contents");
    expect((await host.readAll())["docs/flows/screens.yaml"]).toBe("native contents");
  });

  it("preserves the original failure and reloads partial writes", async () => {
    const state = createState(fakeCore());
    const host = createMemoryHost(project, { name: "partial" });
    await state.open(host);
    const cause = new Error("original command failure");
    const outcome = await state.runExternal(state.files.value, true, async () => {
      host.put("docs/flows/screens.yaml", "partial native contents");
      throw cause;
    });
    expect(outcome).toEqual({ kind: "failed", cause });
    expect(state.files.value["docs/flows/screens.yaml"]).toBe("partial native contents");
  });

  it("retains both command and reload errors when refresh also fails", async () => {
    const state = createState(fakeCore());
    const base = createMemoryHost(project, { name: "unreadable" });
    const reloadCause = new Error("read permission revoked");
    let unreadable = false;
    const host: Host = { kind: base.kind, name: base.name, canWrite: true, stat: (path) => base.stat(path), write: (changes) => base.write(changes), readAll: () => unreadable ? Promise.reject(reloadCause) : base.readAll() };
    await state.open(host);
    const cause = new Error("original command failure");
    expect(await state.runExternal(state.files.value, true, async () => { unreadable = true; throw cause; })).toEqual({ kind: "failed", cause, reloadCause });
  });

  it("reports completed work separately from a failed reload", async () => {
    const state = createState(fakeCore());
    const base = createMemoryHost(project, { name: "refresh" });
    const cause = new Error("disk disconnected");
    let unreadable = false;
    const host: Host = { kind: base.kind, name: base.name, canWrite: true, stat: (path) => base.stat(path), write: (changes) => base.write(changes), readAll: () => unreadable ? Promise.reject(cause) : base.readAll() };
    await state.open(host);
    expect(await state.runExternal(state.files.value, true, async () => { unreadable = true; return 7; })).toEqual({ kind: "reload-failed", value: 7, cause });
  });

  it("does not reload a newer project or overwrite its notice after a late command", async () => {
    const state = createState(fakeCore());
    const old = createMemoryHost(project, { name: "old" });
    await state.open(old);
    let release: () => void = () => undefined;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    const operation = state.runExternal(state.files.value, true, async () => { await wait; return "old result"; });
    await Promise.resolve();
    const newer = createMemoryHost({ "starboard.yaml": "newer" }, { name: "newer" });
    await state.open(newer);
    state.notice.value = "newer notice";
    release();
    expect(await operation).toEqual({ kind: "discarded" });
    expect(state.host.value).toBe(newer);
    expect(state.files.value).toEqual({ "starboard.yaml": "newer" });
    expect(state.notice.value).toBe("newer notice");
  });

  it("refuses unsaved or changed snapshots before invoking a native operation", async () => {
    const state = createState(fakeCore());
    const host = createMemoryHost(project, { name: "guarded" });
    await state.open(host);
    const operation = vi.fn(async () => 1);
    state.dirty.value = new Set(["starboard.yaml"]);
    expect((await state.runExternal(state.files.value, true, operation)).kind).toBe("refused");
    state.dirty.value = new Set();
    const before = state.files.value;
    await state.applyEdit([setOp("docs/flows/screens.yaml", "changed")]);
    expect((await state.runExternal(before, true, operation)).kind).toBe("refused");
    expect(operation).not.toHaveBeenCalled();
  });

  it("keeps read-only commands from reloading or discarding subsequent edits", async () => {
    const state = createState(fakeCore());
    const host = createMemoryHost(project, { name: "readonly-command" });
    await state.open(host);
    const reads = state.reads.value;
    const operation = state.runExternal(state.files.value, false, async () => 5);
    const edit = state.applyEdit([setOp("docs/flows/screens.yaml", "after status")]);
    expect(await operation).toEqual({ kind: "completed", value: 5 });
    expect(await edit).toBe("saved");
    expect(state.reads.value).toBe(reads);
  });
});

it("refuses external execution while a newer project is still loading", async () => {
  const state = createState(fakeCore());
  const old = createMemoryHost(project, { name: "old" });
  await state.open(old);
  let release: (files: Files) => void = () => undefined;
  const wait = new Promise<Files>(resolve => { release = resolve; });
  const next = createMemoryHost(project, { name: "next" });
  const host: Host = { kind: next.kind, name: next.name, canWrite: true, stat: path => next.stat(path), write: changes => next.write(changes), readAll: () => wait };
  const opening = state.open(host);
  const operation = vi.fn(async () => "must not execute on old root");
  expect((await state.runExternal(state.files.value, true, operation)).kind).toBe("refused");
  expect(operation).not.toHaveBeenCalled();
  release(project);
  await opening;
  expect(state.host.value).toBe(host);
});

describe("project sessions for external operations", () => {
  it("advances for every open intent and close, including reopening the same host, but not reload", async () => {
    const state = createState(fakeCore());
    const host = createMemoryHost(project, { name: "session-project" });
    expect(state.projectSession.value).toBe(0);
    await state.open(host);
    expect(state.projectSession.value).toBe(1);
    await state.reload();
    expect(state.projectSession.value).toBe(1);
    await state.open(host);
    expect(state.projectSession.value).toBe(2);
    state.close();
    expect(state.projectSession.value).toBe(3);
  });

  it("advances before a host's delayed read finishes", async () => {
    const state = createState(fakeCore());
    let release: (files: Files) => void = () => undefined;
    const files = new Promise<Files>((resolve) => { release = resolve; });
    const base = createMemoryHost(project, { name: "delayed-project" });
    const host: Host = { kind: base.kind, canWrite: true, name: base.name, readAll: () => files, stat: (path) => base.stat(path), write: (changes) => base.write(changes) };
    const pending = state.open(host);
    expect(state.projectSession.value).toBe(1);
    expect(state.host.value).toBeNull();
    release(project);
    await pending;
  });
});

describe("edits submitted throughout the external refresh window", () => {
  it.each([
    ["read", false], ["stamp", false], ["derive", false],
    ["read", true], ["stamp", true], ["derive", true],
  ] as const)("discards old drafts queued during %s, including refresh failure=%s", async (phase, fails) => {
    const base = createMemoryHost(project, { name: "refresh window" });
    const core = fakeCore();
    const cause = new Error("refresh boundary failed");
    let refreshing = false;
    let entered: () => void = () => undefined;
    let release: () => void = () => undefined;
    const blocked = new Promise<void>(resolve => { entered = resolve; });
    const resume = new Promise<void>(resolve => { release = resolve; });
    const boundary = async (at: string) => {
      if (!refreshing || at !== phase) return;
      entered();
      await resume;
      if (fails) throw cause;
    };
    const host: Host = {
      kind: base.kind, name: base.name, canWrite: true,
      readAll: async () => { await boundary("read"); return base.readAll(); },
      stat: async path => { await boundary("stamp"); return base.stat(path); },
      write: changes => base.write(changes),
    };
    const state = createState({ ...core, model: async files => { await boundary("derive"); return core.model(files); } });
    await state.open(host);
    const source = "docs/flows/screens.yaml";
    const operation = state.runExternal(state.files.value, true, async () => {
      base.put(source, "native command contents");
      refreshing = true;
      return 7;
    });
    await blocked;
    const edit = state.applyChanges({ [source]: "older editor draft" });
    refreshing = false;
    release();
    expect(await operation).toEqual(fails ? { kind: "reload-failed", value: 7, cause } : { kind: "completed", value: 7 });
    expect(await edit).toBe("discarded");
    expect((await base.readAll())[source]).toBe("native command contents");
    if (fails) await state.reload();
    expect(state.files.value[source]).toBe("native command contents");
    expect(await state.applyEdit([setOp(source, "fresh edit after refresh")])).toBe("saved");
    expect((await base.readAll())[source]).toBe("fresh edit after refresh");
  });

  it("does not invalidate a newer project's edits when the old refresh finally settles", async () => {
    const base = createMemoryHost(project, { name: "old refreshing project" });
    let refreshing = false;
    let entered: () => void = () => undefined;
    let release: () => void = () => undefined;
    const blocked = new Promise<void>(resolve => { entered = resolve; });
    const resume = new Promise<void>(resolve => { release = resolve; });
    const host: Host = { kind: base.kind, name: base.name, canWrite: true,
      readAll: async () => { if (refreshing) { entered(); await resume; } return base.readAll(); },
      stat: path => base.stat(path), write: changes => base.write(changes),
    };
    const state = createState(fakeCore());
    await state.open(host);
    const operation = state.runExternal(state.files.value, true, async () => { refreshing = true; return 7; });
    await blocked;
    const newer = createMemoryHost(project, { name: "newer project" });
    await state.open(newer);
    const source = "docs/flows/screens.yaml";
    const edit = state.applyChanges({ [source]: "newer project's edit" });
    release();
    expect(await operation).toEqual({ kind: "discarded" });
    expect(await edit).toBe("saved");
    expect(state.host.value).toBe(newer);
    expect((await newer.readAll())[source]).toBe("newer project's edit");
    expect(await base.readAll()).toEqual(project);
  });
});

describe("undo's steps and restores", () => {
  const FLOW = "docs/flows/flows/a.md";
  const MAP = "docs/flows/generated/app-map.md";

  async function edited(files: Files = project) {
    const host = createMemoryHost(files, { name: "p" });
    const log: string[] = [];
    const state = createState(fakeCore(log));
    await state.open(host);
    let made: FileChange | undefined;
    await state.applyEdit([{ op: "set", key: FLOW, value: "# B\n" }], (change) => { made = change; });
    if (!made) throw new Error("the edit was not heard");
    log.length = 0;
    return { host, state, step: made, log };
  }

  it("puts back exactly what a step left, and makes it again", async () => {
    const { state, step } = await edited();
    expect(await state.applyStep("undo", step)).toBe("saved");
    expect(state.files.value).toEqual(project);
    expect(await state.applyStep("redo", step)).toBe("saved");
    expect(state.files.value[FLOW]).toBe("# B\n");
  });

  it("makes the pages again when the step made some, since a file it does not touch may have changed", async () => {
    const { state, step, log } = await edited();
    expect(await state.applyStep("undo", step)).toBe("saved");
    expect(log).not.toContain("generate");
    const pages = { [MAP]: "# Map of B\n" };
    expect(await state.applyChanges({ ...step.after, ...pages })).toBe("saved");
    log.length = 0;
    const both = { before: { ...step.before, [MAP]: null }, after: { ...step.after, ...pages } };
    expect(await state.applyStep("undo", both)).toBe("saved");
    expect(log).toContain("generate");
  });

  it("puts back exactly what a step left, pages too, on a host that writes only what core worked out", async () => {
    const written: Record<string, string | null>[] = [];
    const memory = createMemoryHost(project, { name: "p" });
    const host: Host = {
      kind: "vscode", name: "p", canWrite: true, writesOnlyCoreChanges: true,
      readAll: () => memory.readAll(), stat: (p) => memory.stat(p),
      write: (changes) => { written.push(changes); return memory.write(changes); },
    };
    const refuse = () => Promise.reject(new Error("not available in the editor's panel"));
    const state = createState({ ...fakeCore(), generate: refuse, fix: refuse });
    await state.open(host);
    const step = { before: { [FLOW]: "# A\n", [MAP]: null }, after: { [FLOW]: "# B\n", [MAP]: "# Map of B\n" } };
    expect(await state.applyChanges(step.after)).toBe("saved");
    expect(await state.applyStep("undo", step)).toBe("saved");
    expect(await state.applyStep("redo", step)).toBe("saved");
    expect(written).toEqual([step.after, step.before, step.after]);
    expect(state.notice.value).toBeNull();
  });

  it("writes nothing over a file that changed since", async () => {
    const { host, state, step } = await edited();
    host.put(FLOW, "theirs");
    await state.reload();
    const before = state.files.value;
    await state.applyStep("undo", step).catch(() => undefined);
    expect(state.files.value).toEqual(before);
    expect(state.files.value[FLOW]).toBe("theirs");
  });

  it("restores older texts and makes the generated pages again", async () => {
    const { state, log } = await edited();
    expect(await state.applyRestore({ [FLOW]: "# Older\n" }, state.files.value)).toBe("saved");
    expect(state.files.value[FLOW]).toBe("# Older\n");
    expect(log).toContain("generate");
    expect(state.notice.value).toBeNull();
  });

  it("deletes the generated pages a restore makes obsolete, not one obsolete before", async () => {
    const [OLD, WIRE] = ["docs/flows/generated/old.md", "docs/flows/generated/wireframes/b.svg"];
    const isMade = (files: Files, p: string) => p === MAP || (p === WIRE && files[FLOW] === "# B\n");
    const core: StateCore = {
      ...fakeCore(),
      fix: (files) => (files[FLOW] === "bad" ? Promise.reject(new Error("load errors")) : Promise.resolve({ write: {}, remove: [OLD, WIRE].filter((p) => p in files && !isMade(files, p)) })),
    };
    const open = async (flow: string) => {
      const state = createState(core);
      await state.open(createMemoryHost({ ...project, [FLOW]: flow, [OLD]: "old", [WIRE]: "<svg/>" }, { name: "p" }));
      return state;
    };
    const state = await open("# B\n");
    expect(await state.applyRestore({ [FLOW]: "# A\n" }, state.files.value)).toBe("saved");
    expect(state.files.value).toMatchObject({ [FLOW]: "# A\n", [OLD]: "old" });
    expect(state.files.value).not.toHaveProperty([WIRE]);
    // What was obsolete in files with load errors can't be told.
    const broken = await open("bad");
    expect(await broken.applyRestore({ [FLOW]: "# A\n" }, broken.files.value)).toBe("saved");
    expect(Object.keys(broken.files.value)).toEqual(expect.not.arrayContaining([OLD, WIRE]));
  });

  it("restores nothing over a file an edit queued ahead of it changed", async () => {
    const { state } = await edited();
    const shown = state.files.value;
    const ahead = state.applyChanges({ [FLOW]: "# Newer\n" });
    await expect(state.applyRestore({ [FLOW]: "# Older\n" }, shown)).rejects.toThrow(`Not restored: ${FLOW} changed`);
    expect(await ahead).toBe("saved");
    expect(state.files.value[FLOW]).toBe("# Newer\n");
    expect(await state.applyRestore({ [FLOW]: "# Older\n" }, state.files.value)).toBe("saved");
  });

  it("restores older texts core can't make the pages from, and says why", async () => {
    const core: StateCore = { ...fakeCore(), generate: () => Promise.reject(new Error("the flow does not parse.")) };
    const state = createState(core);
    await state.open(createMemoryHost(project, { name: "p" }));
    expect(await state.applyRestore({ [FLOW]: "bad" }, state.files.value)).toBe("saved");
    expect(state.files.value[FLOW]).toBe("bad");
    expect(state.notice.value).toBe("Restored. The generated pages were left as they were: the flow does not parse. Fix that, then choose Generate Pages.");
  });

  it("says which errors a restore would bring, not those there already nor the generated pages'", async () => {
    const error = (file: string, message: string) => ({ rule: "r", severity: "error" as const, file, path: "", message, docs: "" });
    const core: StateCore = {
      ...fakeCore(),
      lint: (files) => Promise.resolve({
        diagnostics: [error("starboard.yaml", "old"), ...(files[FLOW] === "bad" ? [error(FLOW, "new"), error(MAP, "stale"), { ...error(FLOW, "meh"), severity: "warn" as const }] : [])],
        errors: 0, warnings: 0, passed: true,
      }),
    };
    const state = createState(core);
    await state.open(createMemoryHost(project, { name: "p" }));
    expect(await state.newErrors({ [FLOW]: "bad" })).toEqual([`${FLOW}: new`]);
    expect(await state.newErrors({ [FLOW]: "good" })).toEqual([]);
  });
});
