// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The e2e tests' way into the app, installed only when navigator.webdriver
// is true (browser automation), and its own chunk otherwise never loaded.
// It opens files in a memory host, reads the open memory host's files (and
// no other host's), changes one of them underneath the app as an outside
// editor would (put, again only on a memory host), and runs core.format, so
// a test can compare what the app wrote with core's canonical form. It
// reaches no file a page script could not already have handed the app.

import type { ProjectAction, ProjectCommandOutput } from "./host/project-commands.ts";
import type { Host } from "./host/host.ts";
import { navigate } from "./router.ts";
import type { EditOp, Files, Theme } from "@c65llc/starboard-core";

import { getCore } from "./core.ts";
import { MemoryHost } from "./host/memory.ts";
import { studioBridge } from "./state/studio.ts";
import { app, openMemory } from "./store.ts";

export interface E2EHook {
  open(files: Files, name: string): Promise<void>;
  /** Disposable native-port fixture; never reaches a registered native root. */
  openCommandFixture(files: Files, output: ProjectCommandOutput, hold?: boolean): Promise<void>;
  commandCalls(): ProjectAction[];
  releaseCommand(): void;
  files(): Promise<Files | null>;
  desktopWorkspace(): void;
  format(files: Files): Promise<Record<string, string>>;
  put(path: string, text: string): Promise<void>;
  /** Read-only authoring facade probe, limited to disposable memory projects. */
  previewWidget(ops: EditOp[], widget: string, theme?: Theme): Promise<string>;
}

export function install(): void {
  let calls: ProjectAction[] = [];
  let release: (() => void) | undefined;
  const hook: E2EHook = {
    openCommandFixture: async (files, output, hold = false) => {
      calls = [];
      const memory = new MemoryHost(files, { name: "Desktop command fixture" });
      const host: Host = {
        kind: "tauri", name: memory.name, canWrite: true,
        readAll: () => memory.readAll(), stat: path => memory.stat(path), write: changes => memory.write(changes),
        projectCommands: {
          run: async (_id, expected, action) => {
            if (expected !== (await memory.readAll())["starboard.yaml"]) throw new Error("Fixture config changed; reopen it and retry.");
            calls.push(action);
            if (hold) await new Promise<void>(resolve => { release = resolve; });
            if (action.kind === "capture") memory.put("docs/flows/command-proof.md", "refreshed native write");
            return { ...output };
          },
          cancel: async () => { output = { ...output, success: false, code: null, cancelled: true }; release?.(); },
        },
      };
      await app.open(host); navigate({ name: "gallery" });
    },
    commandCalls: () => calls.map(action => action.kind === "skills" ? { ...action, agents: [...action.agents] } : { ...action }),
    releaseCommand: () => release?.(),
    open: (files, name) => openMemory(files, name),
    desktopWorkspace: () => {
      if (!(app.host.peek() instanceof MemoryHost)) throw new Error("Open a disposable memory project before enabling the desktop test workspace.");
      studioBridge.value = {
        projectPath: () => null,
        persistence: () => ({ label: "Example Sandbox", detail: "This fixture keeps changes in memory." }),
      };
    },
    files: async () => {
      const host = app.host.value;
      return host instanceof MemoryHost ? host.readAll() : null;
    },
    format: (files) => getCore().format(files),
    previewWidget: (ops, widget, theme) => {
      if (!(app.host.peek() instanceof MemoryHost)) return Promise.reject(new Error("Preview inspection requires a memory project; open the test fixture first."));
      return getCore().previewWidget(app.files.peek(), ops, widget, theme);
    },
    put: (path, text) => {
      const host = app.host.value;
      if (!(host instanceof MemoryHost)) return Promise.reject(new Error("put changes only a memory host's files"));
      host.put(path, text);
      return Promise.resolve();
    },
  };
  (globalThis as unknown as { __starboardE2E: E2EHook }).__starboardE2E = hook;
}
