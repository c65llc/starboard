// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The e2e tests' way into the app, installed only when navigator.webdriver
// is true (browser automation), and its own chunk otherwise never loaded.
// It opens files in a memory host, reads the open memory host's files (and
// no other host's), changes one of them underneath the app as an outside
// editor would (put, again only on a memory host), and runs core.format, so
// a test can compare what the app wrote with core's canonical form. It
// reaches no file a page script could not already have handed the app.

import type { EditOp, Files, Theme } from "@c65llc/starboard-core";

import { getCore } from "./core.ts";
import { MemoryHost } from "./host/memory.ts";
import { studioBridge } from "./shell-adapter.ts";
import { app, openMemory } from "./store.ts";

export interface E2EHook {
  open(files: Files, name: string): Promise<void>;
  files(): Promise<Files | null>;
  desktopWorkspace(): void;
  format(files: Files): Promise<Record<string, string>>;
  put(path: string, text: string): Promise<void>;
  /** Read-only authoring facade probe, limited to disposable memory projects. */
  previewWidget(ops: EditOp[], widget: string, theme?: Theme): Promise<string>;
}

export function install(): void {
  const hook: E2EHook = {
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
