// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The tauri host against a fake of the desktop app's Rust commands: a
// bridge whose invoke answers from files held in memory, as list,
// read_text, stat and write answer from disk, and logs every call; and
// the files-changed event Rust's watcher sends, as the page listens for it.

import type { EditOp, Files, LintResult, Model } from "@c65llc/starboard-core";
import { signal } from "@preact/signals";
import { describe, expect, it } from "vitest";

import { DeletionRefusedError, InvalidPathError, NoProjectError } from "../../src/host/host.ts";
import type { ScopeFn } from "../../src/host/host.ts";
import { CLI_CHANGED, DesktopError, desktopOpener, FILES_CHANGED, followDesign, followOpened, followProject, MENU_CLOSE, MENU_OPEN, onMenuClose, onMenuOpen, tauriCliSetup, TauriHost } from "../../src/host/tauri.ts";
import type { Bridge, Events, Opened, RecentProject } from "../../src/host/tauri.ts";
import { createState, RELOADED_NOTICE } from "../../src/state.ts";
import type { StateCore } from "../../src/state.ts";

// The same scope as host-fsaccess.test.ts: the default content root,
// permissions.yaml read in full, app/ (a root) listed by name, and
// shots/home.png named by a screen.
const scope: ScopeFn = (files) =>
  Promise.resolve({
    content: "docs/flows",
    read: "permissions.yaml" in files ? ["permissions.yaml"] : [],
    present: Object.keys(files).filter((p) => p.startsWith("app/") || p === "shots/home.png"),
    walk: ["app", "docs/flows"],
    named: ["permissions.yaml", "shots/home.png", "shots/gone.png"],
  });

function projectFiles(): Record<string, string> {
  return {
    "starboard.yaml": "version: 1\n",
    "permissions.yaml": "permissions: []\n",
    "docs/flows/screens.yaml": "screens: {}\n",
    "docs/flows/flows/a.md": "# A\n",
    "docs/flows/generated/screens.md": "old\n",
    "app/HomeView.swift": "struct HomeView {}\n",
    "app/node_modules/kit/Card.tsx": "export {}\n",
    "shots/home.png": "png",
    "shots/other.png": "png",
    "notes/todo.txt": "unrelated\n",
    "node_modules/x/package.json": "{}\n",
    "dist/bundle.js": "x",
  };
}

interface Call {
  cmd: string;
  args: Record<string, unknown> | undefined;
}

/** A refusal as Rust's commands reject with one. */
function refusal(name: string, message: string) {
  return { name, message };
}

const BAD = /(^|\/)\.\.(\/|$)|^\/|\\|^[A-Za-z]:/;

/**
 * fakeDesktop is the desktop app as the page sees it: one project, opened
 * as root 0, and the recent list; every call is logged.
 */
function fakeDesktop(files: Record<string, string> = projectFiles()) {
  const calls: Call[] = [];
  let recents: RecentProject[] = [
    { path: "/work/travel-app", name: "travel-app", openedAt: 2 },
    { path: "/work/moved", name: "moved", openedAt: 1 },
  ];
  let dialog: Opened | null = { rootId: 0, name: "travel-app" };
  let arg: Opened | null = null;
  let look: unknown = null;
  // Roots whose content files Rust refuses to read (too large, say).
  const unreadable = new Set<number>();
  // Each file's modified time: 7 as opened, then a later one at each write,
  // the app's own (write) or an outside editor's (outside).
  const mtimes: Record<string, number> = {};
  let tick = 7;
  // After each write lands, as the watcher would see it (afterWrite).
  let afterWrite: () => void = () => undefined;
  const handlers = new Map<string, ((e: { payload: unknown }) => void)[]>();
  const refuse = (path: string) => {
    if (BAD.test(path)) throw refusal("InvalidPathError", `${JSON.stringify(path)} is not a path inside the project; use a relative path written with /.`);
  };
  const bridge: Bridge = {
    invoke(cmd, args) {
      calls.push({ cmd, args });
      const a = (args ?? {}) as Record<string, unknown>;
      try {
        switch (cmd) {
          case "open_dialog":
            return Promise.resolve(dialog);
          case "open_arg":
            return Promise.resolve(arg);
          case "recents":
            return Promise.resolve(recents);
          case "open_recent": {
            const path = a["path"] as string;
            if (!recents.some((r) => r.path === path)) throw refusal("NotRecentError", "That folder is not among the recent projects.");
            if (path === "/work/moved") {
              recents = recents.filter((r) => r.path !== path);
              throw refusal("MovedError", "moved is no longer at /work/moved, so it was removed from Recent.");
            }
            return Promise.resolve({ rootId: 0, name: "travel-app" });
          }
          case "list": {
            const dir = a["dir"] as string;
            refuse(dir);
            const all = Object.keys(files).sort();
            return Promise.resolve(dir === "." ? all : all.filter((p) => p.startsWith(`${dir}/`)));
          }
          case "git_look":
            return Promise.resolve(look);
          case "follow":
          case "watch_also":
            return Promise.resolve(null);
          case "read_text": {
            const path = a["path"] as string;
            refuse(path);
            if (unreadable.has(a["rootId"] as number) && path !== "starboard.yaml") {
              throw refusal("TooLargeError", `${path} is larger than Starboard reads.`);
            }
            return Promise.resolve(files[path] ?? null);
          }
          case "stat": {
            const path = a["path"] as string;
            refuse(path);
            const text = files[path];
            return Promise.resolve(text === undefined ? null : { mtime: mtimes[path] ?? 7, size: new TextEncoder().encode(text).length });
          }
          case "write": {
            const changes = a["changes"] as Record<string, string | null>;
            for (const [path, text] of Object.entries(changes)) {
              if (text === null) Reflect.deleteProperty(files, path);
              else files[path] = text;
              mtimes[path] = ++tick;
            }
            afterWrite();
            return Promise.resolve(null);
          }
        }
        throw refusal("UnknownCommand", cmd);
      } catch (err) {
        return Promise.reject(err);
      }
    },
  };
  const events: Events = {
    listen(event, handler) {
      handlers.set(event, [...(handlers.get(event) ?? []), handler]);
      return Promise.resolve();
    },
  };
  return {
    bridge,
    events,
    calls,
    files,
    /** emit sends event to every listener, as Rust's app.emit does, with no payload unless given one. */
    emit(event: string, payload: unknown = null) {
      for (const h of handlers.get(event) ?? []) h({ payload });
    },
    /** outside writes path as an editor outside the app would. */
    outside(path: string, text: string) {
      files[path] = text;
      mtimes[path] = ++tick;
    },
    /** outsideDelete deletes path as something outside the app would. */
    outsideDelete(path: string) {
      Reflect.deleteProperty(files, path);
    },
    set afterWrite(f: () => void) {
      afterWrite = f;
    },
    get recents() {
      return recents;
    },
    setDialog(o: Opened | null) {
      dialog = o;
    },
    setLook(value: unknown) {
      look = value;
    },
    setArg(o: Opened | null) {
      arg = o;
    },
    /** setUnreadable makes Rust refuse to read rootId's files other than starboard.yaml. */
    setUnreadable(rootId: number) {
      unreadable.add(rootId);
    },
  };
}

function hostOn(fake: ReturnType<typeof fakeDesktop>, s: ScopeFn = scope) {
  return new TauriHost(fake.bridge, { rootId: 0, name: "travel-app" }, s);
}

describe("the tauri host", () => {
  it("is a writable host named after the folder Rust opened", () => {
    const host = hostOn(fakeDesktop());
    expect(host.kind).toBe("tauri");
    expect(host.canWrite).toBe(true);
    expect(host.name).toBe("travel-app");
    expect(host.rootId).toBe(0);
  });

  it("readAll scopes as fsaccess does: the content root and vocabularies read, the rest listed by name", async () => {
    const fake = fakeDesktop();
    const host = hostOn(fake);
    const files = await host.readAll();
    expect(files).toEqual({
      "starboard.yaml": "version: 1\n",
      "permissions.yaml": "permissions: []\n",
      "docs/flows/screens.yaml": "screens: {}\n",
      "docs/flows/flows/a.md": "# A\n",
      "docs/flows/generated/screens.md": "old\n",
      "app/HomeView.swift": "",
      "app/node_modules/kit/Card.tsx": "",
      "shots/home.png": "",
    });
    expect([...host.listedOnly()]).toEqual(["app/HomeView.swift", "app/node_modules/kit/Card.tsx", "shots/home.png"]);
    // Only the folders scope walks are listed: never the whole project,
    // nor node_modules beside them.
    expect(fake.calls.filter((c) => c.cmd === "list").map((c) => c.args)).toEqual([
      { rootId: 0, dir: "app" },
      { rootId: 0, dir: "docs/flows" },
    ]);
    expect(
      fake.calls
        .filter((c) => c.cmd === "read_text")
        .map((c) => c.args?.["path"])
        .sort(),
    ).toEqual(["docs/flows/flows/a.md", "docs/flows/generated/screens.md", "docs/flows/screens.yaml", "permissions.yaml", "starboard.yaml"]);
  });

  it("readAll lists the whole folder when scope says the project can reach anywhere", async () => {
    const whole: ScopeFn = (files) =>
      Promise.resolve({ content: "docs/flows", read: [], present: Object.keys(files).filter((p) => p.startsWith("dist/")), walk: ["."], named: [] });
    const fake = fakeDesktop();
    const files = await hostOn(fake, whole).readAll();
    expect(files["dist/bundle.js"]).toBe("");
    expect(fake.calls.filter((c) => c.cmd === "list").map((c) => c.args)).toEqual([{ rootId: 0, dir: "." }]);
  });

  it("readAll takes a walked folder or a named file Rust refuses as missing, as fsaccess does", async () => {
    const odd: ScopeFn = () =>
      Promise.resolve({ content: "docs/flows", read: [], present: [], walk: ["docs/flows", "../outside"], named: ["../secret.png", "C:\\x.png"] });
    const files = await hostOn(fakeDesktop(), odd).readAll();
    expect(Object.keys(files).sort()).toEqual([
      "docs/flows/flows/a.md",
      "docs/flows/generated/screens.md",
      "docs/flows/screens.yaml",
      "starboard.yaml",
    ]);
  });

  it("readAll of a folder whose starboard.yaml has gone says it is no project", async () => {
    const fake = fakeDesktop({ "docs/flows/screens.yaml": "x" });
    await expect(hostOn(fake).readAll()).rejects.toBeInstanceOf(NoProjectError);
  });

  it("read and stat answer for one file, or null", async () => {
    const host = hostOn(fakeDesktop());
    expect(await host.read?.("docs/flows/screens.yaml")).toBe("screens: {}\n");
    expect(await host.read?.("docs/flows/nope.yaml")).toBeNull();
    expect(await host.stat("docs/flows/screens.yaml")).toEqual({ mtime: 7, size: 12 });
    expect(await host.stat("docs/flows/nope.yaml")).toBeNull();
  });

  it("read and stat refuse a path that is not project-relative before asking Rust", async () => {
    const fake = fakeDesktop();
    const host = hostOn(fake);
    for (const bad of ["../x", "a\\b", "", "a//b"]) {
      await expect(host.stat(bad)).rejects.toBeInstanceOf(InvalidPathError);
      await expect(host.read?.(bad)).rejects.toBeInstanceOf(InvalidPathError);
    }
    expect(fake.calls).toEqual([]);
  });

  it("write sends the changes to Rust's write, for this root", async () => {
    const fake = fakeDesktop();
    const host = hostOn(fake);
    await host.readAll();
    fake.calls.length = 0;
    await host.write({ "docs/flows/screens.yaml": "screens: {a: {}}\n", "docs/flows/generated/screens.md": null }, "New Screen");
    expect(fake.calls).toEqual([
      { cmd: "write", args: { rootId: 0, changes: { "docs/flows/screens.yaml": "screens: {a: {}}\n", "docs/flows/generated/screens.md": null }, about: { label: "New Screen", kept: ["docs/flows/screens.yaml"] } } },
    ]);
    expect(fake.files["docs/flows/screens.yaml"]).toBe("screens: {a: {}}\n");
    expect("docs/flows/generated/screens.md" in fake.files).toBe(false);
  });

  it("keeps the older text of files people write under a content root named generated", async () => {
    const fake = fakeDesktop({ "starboard.yaml": "content: generated\n", "generated/screens.yaml": "screens: {}\n" });
    const host = hostOn(fake, async (files) => ({ ...(await scope(files)), content: "generated" }));
    await host.readAll();
    await host.write({ "generated/screens.yaml": "screens: {a: {}}\n", "generated/generated/map.md": "m" }, "New Screen");
    expect(fake.calls.at(-1)).toMatchObject({ cmd: "write", args: { about: { kept: ["generated/screens.yaml"] } } });
  });

  it("still asks Rust to delete a file it made once the project was read again", async () => {
    const fake = fakeDesktop();
    const host = hostOn(fake);
    const made = "docs/flows/permissions.yaml";
    await host.readAll();
    await host.write({ [made]: "x\n" });
    await host.readAll();
    await host.write({ [made]: null });
    expect(made in fake.files).toBe(false);
  });

  it("takes back a new file whose creation never got as far as its write", async () => {
    const fake = fakeDesktop();
    const host = hostOn(fake);
    await host.readAll();
    // Nothing of this host's, nor on disk: there is nothing to refuse to delete.
    await host.write({ "docs/flows/permissions.yaml": null });
    expect(fake.calls.at(-1)).toMatchObject({ cmd: "write", args: { changes: { "docs/flows/permissions.yaml": null } } });
  });

  it("asks Rust what git has of a file, which it can't tell with Git access off", async () => {
    const fake = fakeDesktop();
    const host = hostOn(fake);
    expect(await host.gitSaved("docs/flows/a.md")).toBe("unknown");
    fake.setLook({ repository: true, head: null, files: { "docs/flows/a.md": "saved" } });
    expect(await host.gitSaved("docs/flows/a.md")).toBe("saved");
    expect(fake.calls.at(-1)).toEqual({ cmd: "git_look", args: { rootId: 0, paths: ["docs/flows/a.md"] } });
    fake.setLook({ files: "DI" });
    await expect(host.gitSaved("docs/flows/a.md")).rejects.toThrow("Restart the app");
    await expect(host.gitSaved("../a.md")).rejects.toBeInstanceOf(InvalidPathError);
  });

  it("write refuses what checkChanges refuses, and asks Rust to write nothing", async () => {
    const fake = fakeDesktop();
    const host = hostOn(fake);
    await host.readAll();
    fake.calls.length = 0;
    await expect(host.write({ "docs/flows/flows/new.md": "# New\n", "starboard.yaml": null })).rejects.toBeInstanceOf(DeletionRefusedError);
    await expect(host.write({ "docs/flows/screens.yaml": null })).rejects.toBeInstanceOf(DeletionRefusedError);
    await expect(host.write({ "../x": "pwned" })).rejects.toBeInstanceOf(InvalidPathError);
    await expect(host.write({ "C:\\x": "pwned" })).rejects.toBeInstanceOf(InvalidPathError);
    expect(fake.calls.filter((c) => c.cmd === "write")).toEqual([]);
    expect(fake.files["starboard.yaml"]).toBe("version: 1\n");
  });

  it("a refusal from Rust rejects under Rust's name, with its message", async () => {
    const fake = fakeDesktop();
    const bridge: Bridge = {
      invoke: (cmd, args) =>
        cmd === "write"
          ? Promise.reject(refusal("ContentUnreadError", "The desktop app could not read starboard.yaml's content setting for certain."))
          : fake.bridge.invoke(cmd, args),
    };
    const host = new TauriHost(bridge, { rootId: 0, name: "travel-app" }, scope);
    await host.readAll();
    const err = await host.write({ "docs/flows/screens.yaml": "x" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DesktopError);
    expect((err as Error).name).toBe("ContentUnreadError");
    expect((err as Error).message).toMatch(/content setting/);
  });

  it("an answer that is not what was asked for is refused", async () => {
    const bridge: Bridge = { invoke: () => Promise.resolve({ not: "a list" }) };
    const host = new TauriHost(bridge, { rootId: 0, name: "x" }, scope);
    await expect(host.stat("a.yaml")).rejects.toThrow(/answer/);
  });
});

describe("opening a project in the desktop app", () => {
  it("Open folder… gives a host for the folder the dialog opened, or null when cancelled", async () => {
    const fake = fakeDesktop();
    const open = desktopOpener(fake.bridge, scope);
    expect(open.kind).toBe("tauri");
    const host = await open.pick();
    expect(host?.kind).toBe("tauri");
    expect(host?.name).toBe("travel-app");
    fake.setDialog(null);
    expect(await open.pick()).toBeNull();
  });

  it("lists the recent projects from Rust and reopens one by its path", async () => {
    const fake = fakeDesktop();
    const open = desktopOpener(fake.bridge, scope);
    expect((await open.recents()).map((r) => r.name)).toEqual(["travel-app", "moved"]);
    const host = await open.reopen("/work/travel-app");
    expect(host.name).toBe("travel-app");
    expect(fake.calls.find((c) => c.cmd === "open_recent")?.args).toEqual({ path: "/work/travel-app" });
  });

  // Review Focus 4: a recent project that has moved says so, and leaves the list.
  it("a recent project that has moved is said to be gone, and is gone from the list", async () => {
    const fake = fakeDesktop();
    const open = desktopOpener(fake.bridge, scope);
    const err = await open.reopen("/work/moved").catch((e: unknown) => e);
    expect((err as Error).name).toBe("MovedError");
    expect((err as Error).message).toMatch(/removed from Recent/);
    expect((await open.recents()).map((r) => r.name)).toEqual(["travel-app"]);
  });

  it("the project the app was started with opens at once, and none gives null", async () => {
    const fake = fakeDesktop();
    const open = desktopOpener(fake.bridge, scope);
    expect(await open.arg()).toBeNull();
    fake.setArg({ rootId: 3, name: "from-the-shell" });
    const host = await open.arg();
    expect(host?.name).toBe("from-the-shell");
    expect((host as TauriHost).rootId).toBe(3);
  });

  it("a recent list or an Opened that is malformed is refused", async () => {
    const bad: Bridge = { invoke: (cmd) => Promise.resolve(cmd === "recents" ? [{ path: 1 }] : { rootId: "0", name: "x" }) };
    const open = desktopOpener(bad, scope);
    await expect(open.recents()).rejects.toThrow(/answer/);
    await expect(open.pick()).rejects.toThrow(/answer/);
  });
});

// stateCore stands in for core's worker: an edit sets each op's key to its
// value; lint and model are empty.
const stateCore: StateCore = {
  edit: (_files: Files, ops: EditOp[]) =>
    Promise.resolve({ files: Object.fromEntries(ops.map((op) => [op.key ?? "", String(op.value)])), diagnostics: [] }),
  lint: (): Promise<LintResult> => Promise.resolve({ diagnostics: [], errors: 0, warnings: 0, passed: true }),
  model: (): Promise<Model> =>
    Promise.resolve({ screens: [], flows: [], areas: [], idPattern: "", refPattern: "", flowIdPattern: "", flowKeys: [], kinds: [], presentations: [], widgets: [], styleRoles: [], kindInfo: [] }),
  linkWidget: async () => ({files: {}, diagnostics: []}),
  fix: () => Promise.resolve({ write: {}, remove: [] }),
    format: () => Promise.resolve({}),
    generate: () => Promise.resolve({}),
};

/**
 * watchedApp is the desktop window as desktop.tsx wires it: the app's
 * state on a tauri host, and files-changed answered by followProject.
 * checks holds each checkDisk an answer ran, and reloads each reload, to
 * await; errors, what an answer failed with.
 */
async function watchedApp() {
  const fake = fakeDesktop();
  const state = createState(stateCore);
  await state.open(hostOn(fake));
  const checks: Promise<boolean>[] = [];
  const reloads: Promise<void>[] = [];
  const errors: unknown[] = [];
  const followed = {
    host: state.host,
    checkDisk: () => {
      const check = state.checkDisk();
      checks.push(check);
      return check;
    },
    reload: () => {
      const reload = state.reload();
      reloads.push(reload);
      return reload;
    },
  };
  await followProject(fake.events, followed, (err) => errors.push(err));
  return { fake, state, checks, reloads, errors };
}

/** settled waits for files-changed's answer, which first lists the walked folders again. */
const settled = () => new Promise((r) => setTimeout(r, 0));

const SCREENS = "docs/flows/screens.yaml";

/** Review Focus 3: the project changing on disk while the app is open. */
describe("files-changed in the desktop app", () => {
  it("listens for Rust's files-changed event", async () => {
    const { fake, checks } = await watchedApp();
    expect(FILES_CHANGED).toBe("files-changed");
    fake.emit("something-else");
    expect(checks).toHaveLength(0);
    fake.emit(FILES_CHANGED);
    await settled();
    expect(checks).toHaveLength(1);
    expect(await checks[0]).toBe(false);
  });

  it("after an outside edit, reloads the project and says so", async () => {
    const { fake, state, checks } = await watchedApp();
    fake.outside(SCREENS, "screens: {home: {}}\n");
    fake.emit(FILES_CHANGED);
    await settled();
    expect(checks).toHaveLength(1);
    expect(await checks[0]).toBe(true);
    expect(state.files.value[SCREENS]).toBe("screens: {home: {}}\n");
    expect(state.notice.value).toBe(RELOADED_NOTICE);
    expect(state.reads.value).toBe(2);
  });

  it("right after the app's own write, reloads nothing: its stamps are the write's", async () => {
    const { fake, state, checks } = await watchedApp();
    // The watcher sees the write the moment it lands, before the app has
    // stamped it again.
    fake.afterWrite = () => fake.emit(FILES_CHANGED);
    expect(await state.applyChanges({ [SCREENS]: "screens: {mine: {}}\n" })).toBe("saved");
    await settled();
    expect(checks).toHaveLength(1);
    expect(await checks[0]).toBe(false);
    // And again once things are quiet, as the debounced event comes.
    fake.emit(FILES_CHANGED);
    await settled();
    expect(await checks[1]).toBe(false);
    expect(state.notice.value).toBeNull();
    expect(state.reads.value).toBe(1);
    expect(state.files.value[SCREENS]).toBe("screens: {mine: {}}\n");
  });

  it("keeps an edit whose save failed, as state keeps it, when nothing changed outside", async () => {
    const { fake, state, checks } = await watchedApp();
    // Rust refuses the write (the disk is full, say): the app keeps the edit to save again.
    const invoke = fake.bridge.invoke;
    fake.bridge.invoke = (cmd, args) =>
      cmd === "write" ? Promise.reject(refusal("IoError", "docs/flows/screens.yaml: No space left on device")) : invoke(cmd, args);
    expect(await state.applyChanges({ [SCREENS]: "screens: {draft: {}}\n" })).toBe("failed");
    fake.emit(FILES_CHANGED);
    await settled();
    expect(await checks[0]).toBe(false);
    expect(state.files.value[SCREENS]).toBe("screens: {draft: {}}\n");
    expect([...state.dirty.value]).toEqual([SCREENS]);
    // Save again still works.
    fake.bridge.invoke = invoke;
    expect(await state.retrySave()).toBe("saved");
    expect(fake.files[SCREENS]).toBe("screens: {draft: {}}\n");
  });

  it("an edit being saved when files-changed comes is saved and kept, not reloaded over", async () => {
    const { fake, state, checks } = await watchedApp();
    // The write is held until released, as a slow disk holds it.
    const invoke = fake.bridge.invoke;
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    fake.bridge.invoke = async (cmd, args) => {
      if (cmd === "write") await held;
      return invoke(cmd, args);
    };
    const saving = state.applyChanges({ [SCREENS]: "screens: {editing: {}}\n" });
    await new Promise((r) => setTimeout(r, 0));
    fake.emit(FILES_CHANGED);
    await settled();
    release();
    expect(await saving).toBe("saved");
    expect(await checks[0]).toBe(false);
    expect(state.files.value[SCREENS]).toBe("screens: {editing: {}}\n");
    expect(fake.files[SCREENS]).toBe("screens: {editing: {}}\n");
    expect(state.notice.value).toBeNull();
  });

  // D14: a file made or deleted outside the app changes no stamp the check
  // reads; the walked folders are listed again, and the project read again.
  it("a new flow written outside the app appears, and a deleted one disappears", async () => {
    const { fake, state, checks, reloads } = await watchedApp();
    fake.outside("docs/flows/flows/new.md", "# New\n");
    fake.emit(FILES_CHANGED);
    await settled();
    expect(reloads).toHaveLength(1);
    expect(checks).toHaveLength(0);
    await reloads[0];
    expect(state.files.value["docs/flows/flows/new.md"]).toBe("# New\n");
    expect(state.notice.value).toBe(RELOADED_NOTICE);
    expect(state.reads.value).toBe(2);

    fake.outsideDelete("docs/flows/flows/a.md");
    fake.emit(FILES_CHANGED);
    await settled();
    expect(reloads).toHaveLength(2);
    await reloads[1];
    expect("docs/flows/flows/a.md" in state.files.value).toBe(false);
    expect(state.reads.value).toBe(3);
  });

  it("a file listed by name only (under a walked root) that is made or deleted outside reloads too", async () => {
    const { fake, state, reloads } = await watchedApp();
    fake.outside("app/SettingsView.swift", "struct SettingsView {}\n");
    fake.emit(FILES_CHANGED);
    await settled();
    await reloads[0];
    expect(state.files.value["app/SettingsView.swift"]).toBe("");
    fake.outsideDelete("app/HomeView.swift");
    fake.emit(FILES_CHANGED);
    await settled();
    await reloads[1];
    expect("app/HomeView.swift" in state.files.value).toBe(false);
  });

  // A file scope names outside every walked folder (a screenshot, a
  // vocabulary) is in no listing: whether it is there is asked of it.
  it("a named file outside every walked folder that is deleted outside reloads", async () => {
    const { fake, state, checks, reloads } = await watchedApp();
    expect(state.files.value["shots/home.png"]).toBe("");
    fake.outsideDelete("shots/home.png");
    fake.emit(FILES_CHANGED);
    await settled();
    expect(reloads).toHaveLength(1);
    expect(checks).toHaveLength(0);
    await reloads[0];
    expect("shots/home.png" in state.files.value).toBe(false);
    expect(state.reads.value).toBe(2);
  });

  it("a named file outside every walked folder that was missing and is made outside reloads", async () => {
    const { fake, state, reloads } = await watchedApp();
    expect("shots/gone.png" in state.files.value).toBe(false);
    fake.outside("shots/gone.png", "png");
    fake.emit(FILES_CHANGED);
    await settled();
    expect(reloads).toHaveLength(1);
    await reloads[0];
    expect(state.reads.value).toBe(2);
  });

  it("a named file the app itself deletes reloads nothing", async () => {
    const own: ScopeFn = (files) =>
      scope(files).then((s) => ({ ...s, named: [...s.named, "docs/flows/generated/screens.md"], walk: ["app"] }));
    const fake = fakeDesktop();
    const state = createState(stateCore);
    await state.open(hostOn(fake, own));
    const host = state.host.value as TauriHost;
    await host.write({ "docs/flows/generated/screens.md": null });
    expect(await host.listingChanged()).toBe(false);
    fake.outsideDelete("shots/home.png");
    expect(await host.listingChanged()).toBe(true);
  });

  it("a file made or deleted outside every walked folder lists nothing new, and only the check runs", async () => {
    const { fake, state, checks, reloads } = await watchedApp();
    fake.outside("notes/later.txt", "x\n");
    fake.emit(FILES_CHANGED);
    await settled();
    expect(reloads).toHaveLength(0);
    expect(await checks[0]).toBe(false);
    expect(state.reads.value).toBe(1);
  });

  it("the app's own new file and deletion reload nothing", async () => {
    const { fake, state, checks, reloads } = await watchedApp();
    fake.afterWrite = () => fake.emit(FILES_CHANGED);
    expect(await state.applyChanges({ "docs/flows/flows/mine.md": "# Mine\n", "docs/flows/generated/screens.md": null })).toBe("saved");
    await settled();
    fake.emit(FILES_CHANGED);
    await settled();
    expect(reloads).toHaveLength(0);
    expect(checks).toHaveLength(2);
    expect(await checks[0]).toBe(false);
    expect(await checks[1]).toBe(false);
    expect(state.reads.value).toBe(1);
    expect(state.notice.value).toBeNull();
    expect(state.files.value["docs/flows/flows/mine.md"]).toBe("# Mine\n");
  });

  it("an edit being saved when a new file appears is saved first, then the project is read again", async () => {
    const { fake, state, reloads } = await watchedApp();
    const invoke = fake.bridge.invoke;
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    fake.bridge.invoke = async (cmd, args) => {
      if (cmd === "write") await held;
      return invoke(cmd, args);
    };
    const saving = state.applyChanges({ [SCREENS]: "screens: {editing: {}}\n" });
    await settled();
    fake.outside("docs/flows/flows/new.md", "# New\n");
    fake.emit(FILES_CHANGED);
    await settled();
    release();
    expect(await saving).toBe("saved");
    await reloads[0];
    expect(fake.files[SCREENS]).toBe("screens: {editing: {}}\n");
    expect(state.files.value[SCREENS]).toBe("screens: {editing: {}}\n");
    expect(state.files.value["docs/flows/flows/new.md"]).toBe("# New\n");
  });

  it("a listing that fails is reported, and nothing is reloaded", async () => {
    const { fake, state, errors } = await watchedApp();
    const invoke = fake.bridge.invoke;
    fake.bridge.invoke = (cmd, args) => (cmd === "list" ? Promise.reject(refusal("IoError", "docs/flows: Permission denied")) : invoke(cmd, args));
    fake.emit(FILES_CHANGED);
    await settled();
    await settled();
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toMatch(/Permission denied/);
    expect(state.reads.value).toBe(1);
  });
});

/** D13: the native menu's File → Open Folder… and Open Recent. */
describe("the desktop app's menu", () => {
  /** menuApp is desktop.tsx's wiring: menu-open runs the open actions, which open through the desktop opener. */
  async function menuApp() {
    const fake = fakeDesktop();
    const state = createState(stateCore);
    const opener = desktopOpener(fake.bridge, scope);
    const opens: Promise<void>[] = [];
    const run = (make: () => Promise<TauriHost | null>) => {
      const open = make().then((h) => (h ? state.open(h) : undefined));
      opens.push(open.catch(() => undefined));
      return open;
    };
    await onMenuOpen(fake.events, {
      folder: () => run(() => opener.pick() as Promise<TauriHost | null>),
      recent: (path) => run(() => opener.reopen(path) as Promise<TauriHost>),
    });
    return { fake, state, opens };
  }

  it("Open Folder… runs the folder dialog and opens the project it gives", async () => {
    const { fake, state, opens } = await menuApp();
    expect(MENU_OPEN).toBe("menu-open");
    fake.emit(MENU_OPEN, { kind: "folder" });
    await opens[0];
    expect(fake.calls.map((c) => c.cmd)).toContain("open_dialog");
    expect(state.host.value?.name).toBe("travel-app");
    expect(state.files.value[SCREENS]).toBe("screens: {}\n");
  });

  it("a project chosen from Open Recent opens through open_recent, as the start screen opens it", async () => {
    const { fake, state, opens } = await menuApp();
    fake.emit(MENU_OPEN, { kind: "recent", path: "/work/travel-app" });
    await opens[0];
    expect(fake.calls.find((c) => c.cmd === "open_recent")?.args).toEqual({ path: "/work/travel-app" });
    expect(state.host.value?.name).toBe("travel-app");
  });

  it("File → Close Project (menu-close) closes the project, as the project menu's Close Project does", async () => {
    const fake = fakeDesktop();
    let closed = 0;
    await onMenuClose(fake.events, () => (closed += 1));
    expect(MENU_CLOSE).toBe("menu-close");
    fake.emit(MENU_CLOSE, null);
    expect(closed).toBe(1);
    expect(fake.calls).toEqual([]);
  });

  it("a malformed menu-open opens nothing", async () => {
    const { fake, opens } = await menuApp();
    for (const payload of [null, "folder", { kind: "recent" }, { kind: "recent", path: 3 }, { kind: "quit" }]) {
      fake.emit(MENU_OPEN, payload);
    }
    expect(opens).toHaveLength(0);
    expect(fake.calls).toEqual([]);
  });
});

/** D17: Rust's watch moves to a project only once the page has opened it. */
describe("following the project the desktop app shows", () => {
  /** followedApp is desktop.tsx's wiring: the app's state, and followOpened on its host. */
  function followedApp() {
    const fake = fakeDesktop();
    const state = createState(stateCore);
    const opener = desktopOpener(fake.bridge, scope);
    const errors: unknown[] = [];
    followOpened(state.host, (err) => errors.push(err));
    const follows = () => fake.calls.filter((c) => c.cmd === "follow").map((c) => c.args);
    const openFromDialog = async (opened: Opened) => {
      fake.setDialog(opened);
      const host = await opener.pick();
      if (host) await state.open(host);
    };
    return { fake, state, errors, follows, openFromDialog };
  }

  it("a project opened from the dialog is followed by its root id once it has been read", async () => {
    const { state, errors, follows, openFromDialog } = followedApp();
    expect(follows()).toEqual([]);
    await openFromDialog({ rootId: 0, name: "alpha" });
    expect(follows()).toEqual([{ rootId: 0 }]);
    await openFromDialog({ rootId: 1, name: "beta" });
    expect(state.host.value?.name).toBe("beta");
    expect(follows()).toEqual([{ rootId: 0 }, { rootId: 1 }]);
    expect(errors).toEqual([]);
  });

  it("an open of another project that fails as it is read keeps the shown project, and its watch", async () => {
    const { fake, state, errors, follows, openFromDialog } = followedApp();
    await openFromDialog({ rootId: 0, name: "alpha" });
    fake.setUnreadable(1);
    await expect(openFromDialog({ rootId: 1, name: "beta" })).rejects.toThrow(/larger than Starboard reads/);
    expect(state.host.value?.name).toBe("alpha");
    expect(follows()).toEqual([{ rootId: 0 }]);
    expect(errors).toEqual([]);
  });

  it("reading the shown project again follows nothing new", async () => {
    const { state, follows, openFromDialog } = followedApp();
    await openFromDialog({ rootId: 0, name: "alpha" });
    await state.reload();
    expect(follows()).toEqual([{ rootId: 0 }]);
  });

  it("a follow Rust refuses is reported", async () => {
    const fake = fakeDesktop();
    const state = createState(stateCore);
    const errors: unknown[] = [];
    followOpened(state.host, (err) => errors.push(err));
    const bridge: Bridge = {
      invoke: (cmd, args) =>
        cmd === "follow" ? Promise.reject(refusal("UnknownRootError", "No project is open as root 4.")) : fake.bridge.invoke(cmd, args),
    };
    await state.open(new TauriHost(bridge, { rootId: 4, name: "gone" }, scope));
    await settled();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(DesktopError);
    expect((errors[0] as DesktopError).name).toBe("UnknownRootError");
  });
});

/** The design system's contract is the one file the watcher is told to follow, though it lives under a skipped folder (build/). */
describe("watching the design contract the desktop app shows", () => {
  const design = (contract: string, ok = true) => ({ path: "brand", contract, hash: "0", axes: [], widgets: [], ok });
  const modelWith = (d?: ReturnType<typeof design>): Model => ({
    screens: [],
    flows: [],
    areas: [],
    idPattern: "",
    refPattern: "",
    flowIdPattern: "",
    flowKeys: [],
    kinds: [],
    presentations: [],
    widgets: [],
    styleRoles: [],
    kindInfo: [],
    ...(d ? { design: d } : {}),
  });

  function wired() {
    const fake = fakeDesktop();
    const host = signal<TauriHost | null>(null);
    const model = signal<Model | null>(null);
    const errors: unknown[] = [];
    followDesign(host, model, (err) => errors.push(err));
    const watches = () => fake.calls.filter((c) => c.cmd === "watch_also").map((c) => c.args);
    const show = (rootId: number) => {
      host.value = new TauriHost(fake.bridge, { rootId, name: "p" }, scope);
    };
    return { fake, host, model, errors, watches, show };
  }

  it("tells Rust the contract of the project shown, under its root id", async () => {
    const { model, watches, show } = wired();
    show(3);
    expect(watches()).toEqual([]);
    model.value = modelWith(design("brand/build/tokens.json"));
    await settled();
    expect(watches()).toEqual([{ rootId: 3, paths: ["brand/build/tokens.json"] }]);
  });

  it("says nothing again for the same contract, and says it anew for another or another project", async () => {
    const { model, watches, show } = wired();
    show(0);
    model.value = modelWith(design("brand/build/tokens.json"));
    model.value = modelWith({ ...design("brand/build/tokens.json"), hash: "1" });
    await settled();
    expect(watches()).toHaveLength(1);
    model.value = modelWith(design("brand/out/tokens.json"));
    await settled();
    expect(watches()).toHaveLength(2);
    show(1);
    await settled();
    expect(watches()).toEqual([
      { rootId: 0, paths: ["brand/build/tokens.json"] },
      { rootId: 0, paths: ["brand/out/tokens.json"] },
      { rootId: 1, paths: ["brand/out/tokens.json"] },
    ]);
  });

  it("names no path for a design that cannot be located, follows one that is located but unusable, and clears the watch when the design goes", async () => {
    const { model, watches, show } = wired();
    show(0);
    model.value = modelWith();
    await settled();
    expect(watches()).toEqual([]); // nothing was ever named: nothing to clear
    // A contract that cannot be located has no path to follow.
    model.value = modelWith(design("", false));
    await settled();
    expect(watches()).toEqual([]);
    // One located but missing or invalid (ok false) is still followed: it is the file a rebuild is about to make.
    model.value = modelWith(design("brand/build/tokens.json", false));
    await settled();
    model.value = modelWith(design("brand/build/tokens.json"));
    await settled();
    expect(watches()).toEqual([{ rootId: 0, paths: ["brand/build/tokens.json"] }]);
    model.value = modelWith();
    await settled();
    expect(watches()).toEqual([
      { rootId: 0, paths: ["brand/build/tokens.json"] },
      { rootId: 0, paths: [] },
    ]);
  });

  it("reports a watch Rust refuses", async () => {
    const fake = fakeDesktop();
    const host = signal<TauriHost | null>(null);
    const model = signal<Model | null>(null);
    const errors: unknown[] = [];
    followDesign(host, model, (err) => errors.push(err));
    const bridge: Bridge = {
      invoke: (cmd, args) => (cmd === "watch_also" ? Promise.reject(refusal("InvalidPathError", "no")) : fake.bridge.invoke(cmd, args)),
    };
    host.value = new TauriHost(bridge, { rootId: 0, name: "p" }, scope);
    model.value = modelWith(design("brand/build/tokens.json"));
    await settled();
    expect(errors).toHaveLength(1);
    expect((errors[0] as DesktopError).name).toBe("InvalidPathError");
  });
});

describe("the start screen's offer of the CLI in the desktop app", () => {
  it("asks Rust, listens for cli-changed once, and never unlistens (no permission for it)", async () => {
    const calls: string[] = [];
    const listened: string[] = [];
    let fire: (() => void) | undefined;
    const bridge: Bridge = {
      invoke: (cmd) => {
        calls.push(cmd);
        return Promise.resolve(cmd === "cli_offer" ? true : null);
      },
    };
    const events: Events = {
      listen: (event, handler) => {
        listened.push(event);
        fire = () => handler({ payload: null });
        return Promise.resolve(() => {
          throw new Error("unlisten is not allowed");
        });
      },
    };
    const setup = tauriCliSetup(bridge, events);
    expect(await setup.offered()).toBe(true);
    await setup.install();
    expect(calls).toEqual(["cli_offer", "cli_install"]);
    let a = 0;
    let b = 0;
    const stopA = await setup.onInstalled(() => a++);
    await setup.onInstalled(() => b++);
    expect(listened).toEqual([CLI_CHANGED]);
    fire?.();
    stopA();
    fire?.();
    expect([a, b]).toEqual([1, 2]);
  });
});


describe("native SVG export", () => {
  it("passes an SVG and basename to the native save dialog and preserves cancellation", async () => {
    const calls: Call[] = [];
    let answer: unknown = true;
    const bridge: Bridge = { invoke: async (cmd, args) => { calls.push({ cmd, args }); return answer; } };
    const host = new TauriHost(bridge, { rootId: 7, name: "Export fixture" }, scope);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg">雪</svg>';
    expect(await host.exportSvg("demo.phone.svg", svg)).toBe(true);
    answer = false;
    expect(await host.exportSvg("demo.phone.svg", svg)).toBe(false);
    expect(calls).toEqual([
      { cmd: "export_svg", args: { rootId: 7, filename: "demo.phone.svg", svg } },
      { cmd: "export_svg", args: { rootId: 7, filename: "demo.phone.svg", svg } },
    ]);
  });

  it("refuses malformed replies and keeps the native save error", async () => {
    const host = new TauriHost({ invoke: async () => "saved" }, { rootId: 0, name: "Export fixture" }, scope);
    await expect(host.exportSvg("demo.svg", "<svg/>" )).rejects.toMatchObject({ name: "InvalidAnswer" });
    const refused = new TauriHost({ invoke: async () => { throw { name: "SvgExportError", message: "Could not save: disk full. Choose another folder and retry." }; } }, { rootId: 0, name: "Export fixture" }, scope);
    await expect(refused.exportSvg("demo.svg", "<svg/>" )).rejects.toMatchObject({ name: "SvgExportError", message: "Could not save: disk full. Choose another folder and retry." });
  });
});
