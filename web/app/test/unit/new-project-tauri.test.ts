// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { expect, it } from "vitest";
import { desktopOpener, TauriHost } from "../../src/host/tauri.ts";
import type { Bridge } from "../../src/host/tauri.ts";
import type { ScopeFn } from "../../src/host/host.ts";

const scope: ScopeFn = async () => ({ content: "docs/flows", walk: [], named: [], read: [], present: [] });
const files = { "starboard.yaml": "version: 1\n" };

it("creates only through the native picker command and opens the returned registered root", async () => {
  const calls: { cmd: string; args: unknown }[] = [];
  const bridge: Bridge = { invoke: async (cmd, args) => { calls.push({ cmd, args }); return { rootId: 19, name: "new-app" }; } };
  const host = await desktopOpener(bridge, scope).createProject!(files);
  expect(host).toBeInstanceOf(TauriHost);
  expect((host as TauriHost).rootId).toBe(19);
  expect(host?.name).toBe("new-app");
  expect(calls).toEqual([{ cmd: "initialize_project", args: { files } }]);
});

it("preserves native cancellation and refuses malformed opened-root replies", async () => {
  const cancelled: Bridge = { invoke: async () => null };
  expect(await desktopOpener(cancelled, scope).createProject!(files)).toBeNull();
  const malformed: Bridge = { invoke: async () => ({ rootId: "outside", name: "x" }) };
  await expect(desktopOpener(malformed, scope).createProject!(files)).rejects.toThrow(/answer/);
  const refused: Bridge = { invoke: async () => { throw { name: "ProjectCreationError", message: "Folder occupied. Choose an empty folder and retry." }; } };
  await expect(desktopOpener(refused, scope).createProject!(files)).rejects.toMatchObject({ name: "ProjectCreationError", message: expect.stringContaining("empty folder") });
});
