// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { expect, it } from "vitest";
import { TauriHost } from "../../src/host/tauri.ts";
import type { Bridge } from "../../src/host/tauri.ts";
import type { ProjectCommandOutput } from "../../src/host/project-commands.ts";
import type { ScopeFn } from "../../src/host/host.ts";

const scope: ScopeFn = async () => ({ content: "docs/flows", walk: [], named: [], read: [], present: [] });
const output: ProjectCommandOutput = { success: true, code: 0, stdout: "done", stderr: "", truncated: false, cancelled: false, timedOut: false };

it("binds fixed project actions and cancellation to the host's registered root", async () => {
  const calls: { cmd: string; args: unknown }[] = [];
  const bridge: Bridge = { invoke: async (cmd, args) => { calls.push({ cmd, args }); return cmd === "project_command" ? output : null; } };
  const host = new TauriHost(bridge, { rootId: 9, name: "native" }, scope);
  expect(await host.projectCommands.run("request-id", "version: 1\n", { kind: "capture" })).toEqual(output);
  await host.projectCommands.cancel("request-id");
  expect(calls).toEqual([
    { cmd: "project_command", args: { rootId: 9, requestId: "request-id", expectedConfig: "version: 1\n", action: { kind: "capture" } } },
    { cmd: "cancel_project_command", args: { rootId: 9, requestId: "request-id" } },
  ]);
});

it("rejects malformed or contradictory output and preserves native refusal causes", async () => {
  for (const value of [
    null, [], { ...output, code: "0" }, { ...output, code: 0.5 },
    { ...output, code: -2_147_483_649 }, { ...output, code: 2_147_483_648 },
    { ...output, stdout: null }, { ...output, stderr: null },
    { ...output, success: "true" }, { ...output, truncated: 1 },
    { ...output, cancelled: undefined }, { ...output, timedOut: "false" },
    { ...output, cancelled: true }, { ...output, timedOut: true },
  ]) {
    const bridge: Bridge = { invoke: async () => value };
    await expect(new TauriHost(bridge, { rootId: 2, name: "native" }, scope).projectCommands.run("id", "", { kind: "base-status" })).rejects.toThrow(/answer/);
  }
  const bridge: Bridge = { invoke: async () => { throw { name: "ProjectCommandConfigChangedError", message: "starboard.yaml changed. Reload and retry." }; } };
  await expect(new TauriHost(bridge, { rootId: 2, name: "native" }, scope).projectCommands.run("id", "", { kind: "base-status" })).rejects.toMatchObject({ name: "ProjectCommandConfigChangedError", message: expect.stringContaining("Reload") });
});

it("retains valid failure, cancellation, deadline and truncation replies", async () => {
  for (const value of [
    { ...output, success: false, code: 9, stderr: "original native failure" },
    { ...output, success: false, code: null, cancelled: true },
    { ...output, success: false, code: null, timedOut: true },
    { ...output, truncated: true },
  ]) {
    const bridge: Bridge = { invoke: async () => value };
    const host = new TauriHost(bridge, { rootId: 2, name: "native" }, scope);
    expect(await host.projectCommands.run("request-id", "version: 1\n", { kind: "base-status" })).toEqual(value);
  }
});
