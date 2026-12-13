// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { EditOp } from "@c65llc/starboard-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const preview = vi.hoisted(() => vi.fn());
vi.mock("../../src/core.ts", () => ({ getCore: () => ({ previewWidget: preview }) }));
vi.mock("../../src/store.ts", async () => {
  const { signal } = await import("@preact/signals");
  return { app: { host: signal(null), files: signal({}) }, openMemory: vi.fn() };
});
import { install } from "../../src/e2e-hook.ts";
import type { E2EHook } from "../../src/e2e-hook.ts";
import { MemoryHost } from "../../src/host/memory.ts";
import { app } from "../../src/store.ts";

const hook = () => (globalThis as unknown as { __starboardE2E: E2EHook }).__starboardE2E;
const ops: EditOp[] = [{ op: "addWidget", value: { id: "draft-widget" } }];
beforeEach(() => { preview.mockReset().mockResolvedValue("<svg>Draft</svg>"); install(); });
afterEach(() => { Reflect.deleteProperty(globalThis, "__starboardE2E"); vi.restoreAllMocks(); });

it("the automation preview refuses a real folder before accessing the authoring facade", async () => {
  app.host.value = { kind: "fsaccess", name: "Folder", canWrite: true, readAll: vi.fn(), stat: vi.fn(), write: vi.fn() };
  await expect(hook().previewWidget(ops, "draft-widget")).rejects.toThrow("requires a memory project");
  expect(preview).not.toHaveBeenCalled();
});

it("the automation preview reads only the disposable snapshot and never invokes its writer", async () => {
  const files = { "starboard.yaml": "version: 1\n" };
  const host = new MemoryHost(files, { name: "Preview fixture" });
  const write = vi.spyOn(host, "write");
  app.host.value = host;
  app.files.value = files;
  const theme = { modes: { appearance: "dark", density: "compact" } };
  expect(await hook().previewWidget(ops, "draft-widget", theme)).toBe("<svg>Draft</svg>");
  expect(preview).toHaveBeenCalledWith(files, ops, "draft-widget", theme);
  expect(await host.readAll()).toEqual(files);
  expect(write).not.toHaveBeenCalled();
});
