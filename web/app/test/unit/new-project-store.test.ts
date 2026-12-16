// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { afterAll, afterEach, expect, it, vi } from "vitest";
vi.mock("../../src/core.ts", async () => {
  const { createNodeCore } = await import("@c65llc/starboard-core/node");
  const core = createNodeCore();
  return { getCore: () => core, dryEdit: core.edit };
});

import { getCore } from "../../src/core.ts";
import { createMemoryHost } from "../../src/host/memory.ts";
import type { Files, Host, NativeOpener } from "../../src/host/host.ts";
import { app, canCreateProject, nativeOpener, nativeRecentsChanged, newProjectOpen, openError, openNativeFolder, projectCreation } from "../../src/store.ts";
import { shellHost } from "../../src/shell-adapter.ts";
import { closeProject } from "../../src/shell.ts";
import { discardScreenDraft, saveScreenDraft, stageScreenProperty } from "../../src/screens/studio-draft.ts";
import { folder } from "./fake-fs.ts";

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (cause: Error) => void = () => undefined;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function opener(createProject: NonNullable<NativeOpener["createProject"]>): NativeOpener {
  return { kind: "tauri", createProject, pick: async () => null, recents: async () => [], reopen: async () => { throw new Error("unused"); }, arg: async () => null };
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); nativeOpener.value = null; newProjectOpen.value = false; app.close(); });
afterAll(() => getCore().close());

it("offers the native File command before a project is open, then creates with the real worker plan and opens it", async () => {
  let planned: Files = {};
  nativeOpener.value = opener(async (files) => { planned = files; return createMemoryHost(files, { name: "created-native" }); });
  expect(canCreateProject()).toBe(true);
  const command = shellHost.commands().find((entry) => entry.id === "new-project");
  expect(command?.menu).toBe("file");
  expect(command?.label).toBe("New Project…");
  command?.run();
  expect(newProjectOpen.value).toBe(true);
  const before = nativeRecentsChanged.value;
  expect(await projectCreation.run(["web", "ios"])).toBe("created");
  expect(planned).toEqual(await getCore().init(["web", "ios"]));
  expect(app.host.value?.name).toBe("created-native");
  expect(app.lint.value?.errors).toBe(0);
  expect(location.hash).toBe("#/gallery");
  expect(nativeRecentsChanged.value).toBe(before + 1);
});

it("calls the browser picker during the gesture and writes/opens the actual worker's starter files", async () => {
  const directory = folder("created-browser", {});
  const calls: string[] = [];
  vi.stubGlobal("showDirectoryPicker", () => { calls.push("picker"); return Promise.resolve(directory); });
  const init = vi.spyOn(getCore(), "init");
  const pending = projectCreation.run(["web"]);
  expect(calls).toEqual(["picker"]);
  expect(init).not.toHaveBeenCalled();
  expect(await pending).toBe("created");
  expect(init).toHaveBeenCalledWith(["web"]);
  const expected = await getCore().init(["web"]);
  for (const [path, text] of Object.entries(expected)) expect(directory.read(path)).toBe(text);
  expect(app.host.value?.kind).toBe("fsaccess");
  expect(app.lint.value?.errors).toBe(0);
});

it("discards initialization when a newer native folder picker begins, before that picker's host has loaded", async () => {
  const initialized = await getCore().init(["web"]);
  const init = deferred<Files>();
  const pick = deferred<Host | null>();
  const create = vi.fn(async (files: Files) => createMemoryHost(files, { name: "old-creation" }));
  const native = opener(create);
  native.pick = () => pick.promise;
  nativeOpener.value = native;
  vi.spyOn(getCore(), "init").mockReturnValueOnce(init.promise);
  const creation = projectCreation.run(["web"]);
  const newer = openNativeFolder();
  init.resolve(initialized);
  expect(await creation).toBe("discarded");
  expect(create).not.toHaveBeenCalled();
  pick.resolve(createMemoryHost(initialized, { name: "newer-picked-project" }));
  await newer;
  expect(app.host.value?.name).toBe("newer-picked-project");
});

it("suppresses a late native picker error after a newer close intent", async () => {
  const pick = deferred<Host | null>();
  const native = opener(async () => null);
  native.pick = () => pick.promise;
  nativeOpener.value = native;
  const pending = openNativeFolder();
  app.close();
  pick.reject(new Error("old picker failure"));
  await pending;
  expect(openError.value).toBeNull();
});

it("never advertises creation in an editor panel even when other capabilities exist", async () => {
  const files = await getCore().init([]);
  const base = createMemoryHost(files, { name: "editor" });
  const panel: Host = { kind: "vscode", canWrite: true, name: base.name, readAll: () => base.readAll(), stat: (path) => base.stat(path), write: (changes) => base.write(changes) };
  await app.open(panel);
  nativeOpener.value = opener(async () => null);
  expect(canCreateProject()).toBe(false);
  expect(shellHost.commands().find((entry) => entry.id === "new-project")).toBeUndefined();
});

it("keeps a desktop property draft when the user starts to create, switch, or close a project", async () => {
  const files = await getCore().init(["web"]);
  const screen = await getCore().edit(files, [{ op: "addScreen", value: { id: "auth.sign-in", title: "Sign in" } }]);
  const host = createMemoryHost({ ...files, ...screen.files }, { name: "travel with draft" });
  await app.open(host);
  const native = opener(async () => null);
  const pick = vi.fn(async () => null);
  native.pick = pick;
  nativeOpener.value = native;
  await stageScreenProperty({ op: "set", screen: "auth.sign-in", path: "", key: "title", value: "New draft title" });

  expect(shellHost.commands().find(entry => entry.id === "new-project")?.enabled).toBe(false);
  await openNativeFolder();
  expect(pick).not.toHaveBeenCalled();
  expect(app.notice.value).toMatch(/Save or discard/);
  const confirm = vi.fn(() => false);
  expect(closeProject(confirm)).toBe(false);
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining("1 change is not saved"));
  expect(app.host.value).toBe(host);

  discardScreenDraft();
  await openNativeFolder();
  expect(pick).toHaveBeenCalledOnce();
  expect(shellHost.commands().find(entry => entry.id === "new-project")?.enabled).toBe(true);

  const delayed = deferred<Host | null>();
  native.pick = () => delayed.promise;
  const switching = openNativeFolder();
  await stageScreenProperty({ op: "set", screen: "auth.sign-in", path: "", key: "title", value: "Draft during picker" });
  delayed.resolve(createMemoryHost(files, { name: "newer picker result" }));
  await switching;
  expect(app.host.value).toBe(host);
  discardScreenDraft();
});

it("keeps saved files intact while a required screen title draft is empty", async () => {
  const files = await getCore().init(["web"]);
  const screen = await getCore().edit(files, [{ op: "addScreen", value: { id: "auth.sign-in", title: "Sign in" } }]);
  await app.open(createMemoryHost({ ...files, ...screen.files }, { name: "title-validation" }));
  const before = app.files.value;
  const title = { op: "set", screen: "auth.sign-in", path: "", key: "title" } as const;
  await stageScreenProperty({ ...title, value: "Intermediate title" });
  await stageScreenProperty({ ...title, value: "   " });
  await saveScreenDraft();
  expect(app.files.value).toEqual(before);
  await stageScreenProperty({ ...title, value: "Final screen title" });
  await saveScreenDraft();
  expect(app.model.value?.screens.find(entry => entry.id === "auth.sign-in")?.title).toBe("Final screen title");
});

it("refuses New Project while an editor-local draft remains unsaved", async () => {
  const { signal } = await import("@preact/signals");
  const { registerPendingDraft } = await import("../../src/store.ts");
  const draft = signal(true);
  const release = registerPendingDraft(draft);
  const create = vi.fn(async (files: Files) => createMemoryHost(files, { name: "new" }));
  nativeOpener.value = opener(create);
  try {
    expect(app.dirty.value.size).toBe(0);
    expect(shellHost.commands().find(entry => entry.id === "new-project")?.enabled).toBe(false);
    expect(await projectCreation.run(["web"])).toBe("refused");
    expect(create).not.toHaveBeenCalled();
    draft.value = false;
    expect(shellHost.commands().find(entry => entry.id === "new-project")?.enabled).toBe(true);
    expect(await projectCreation.run(["web"])).toBe("created");
  } finally { release(); }
});
