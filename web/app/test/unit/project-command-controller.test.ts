// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { expect, it, vi } from "vitest";
import { createProjectCommandController } from "../../src/project-command-controller.ts";
import type { ProjectCommandPorts } from "../../src/project-command-controller.ts";
import type { ProjectAction, ProjectCommandOutput, ProjectCommands } from "../../src/host/project-commands.ts";
import { createMemoryHost } from "../../src/host/memory.ts";
import type { Host } from "../../src/host/host.ts";

const success: ProjectCommandOutput = { success: true, code: 0, stdout: "done", stderr: "", truncated: false, cancelled: false, timedOut: false };
const cancelled: ProjectCommandOutput = { ...success, success: false, code: null, cancelled: true };
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (cause: Error) => void = () => undefined;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function setup() {
  const files = { "starboard.yaml": "version: 1\n" };
  const base = createMemoryHost(files, { name: "native" });
  const run = vi.fn<ProjectCommands["run"]>(async () => ({ ...success }));
  const cancel = vi.fn<ProjectCommands["cancel"]>(async () => undefined);
  const host: Host = { kind: "tauri", name: base.name, canWrite: true, readAll: () => base.readAll(), stat: (path) => base.stat(path), write: (changes) => base.write(changes), projectCommands: { run, cancel } };
  const context = { session: 1, host: host as Host | null, files, hasPendingChanges: false };
  const notices: string[] = [];
  const writes: boolean[] = [];
  const ports: ProjectCommandPorts = {
    context: () => context,
    requestId: () => "00000000-0000-4000-8000-000000000001",
    execute: async (_snapshot, mutates, operation) => {
      writes.push(mutates);
      const value = await operation(host);
      if (mutates) context.files = { ...context.files };
      return { kind: "completed", value };
    },
    notice: (message) => { notices.push(message); },
  };
  return { context, host, run, cancel, notices, writes, ports, controller: createProjectCommandController(ports) };
}

it("runs only on a real writable desktop host and refuses pending changes", async () => {
  const test = setup();
  test.context.host = null;
  expect(await test.controller.run({ kind: "capture" })).toBe("refused");
  test.context.host = test.host;
  test.context.hasPendingChanges = true;
  expect(await test.controller.run({ kind: "capture" })).toBe("refused");
  expect(test.run).not.toHaveBeenCalled();
  expect(test.controller.problem.value).toMatch(/Save|download/);
});

it("requires a successful current preview before applying base or skills changes", async () => {
  const test = setup();
  const update: ProjectAction = { kind: "base-update", commit: "a".repeat(40), preview: false };
  expect(await test.controller.run(update)).toBe("refused");
  expect(test.run).not.toHaveBeenCalled();
  expect(await test.controller.run({ ...update, preview: true })).toBe("completed");
  expect(test.controller.canApply(update)).toBe(true);
  expect(await test.controller.run(update)).toBe("completed");
  expect(test.writes).toEqual([false, true]);
  expect(test.controller.canApply(update)).toBe(false);
  const skills: ProjectAction = { kind: "skills", agents: ["codex"], preview: false };
  expect(await test.controller.run(skills)).toBe("refused");
  expect(await test.controller.run({ ...skills, preview: true })).toBe("completed");
  test.context.files = { ...test.context.files };
  expect(test.controller.canApply(skills)).toBe(false);
  expect(await test.controller.run(skills)).toBe("refused");
});

it("validates immutable update hashes and supported agents before native execution", async () => {
  const test = setup();
  expect(await test.controller.run({ kind: "base-update", commit: "HEAD", preview: true })).toBe("refused");
  expect(await test.controller.run({ kind: "skills", agents: ["unknown"], preview: true })).toBe("refused");
  expect(test.run).not.toHaveBeenCalled();
});

it("isolates selected agents and refuses duplicate running requests", async () => {
  const test = setup();
  const wait = deferred<ProjectCommandOutput>();
  test.run.mockImplementationOnce(() => wait.promise);
  const agents = ["codex"];
  const pending = test.controller.run({ kind: "skills", agents, preview: true });
  agents.push("cursor");
  expect(await test.controller.run({ kind: "base-status" })).toBe("busy");
  expect(test.run.mock.calls[0]?.[2]).toEqual({ kind: "skills", agents: ["codex"], preview: true });
  wait.resolve(success);
  expect(await pending).toBe("completed");
});

it("cancels the exact native request and retains output after possible partial writes", async () => {
  const test = setup();
  const wait = deferred<ProjectCommandOutput>();
  test.run.mockImplementationOnce(() => wait.promise);
  const pending = test.controller.run({ kind: "capture" });
  await test.controller.cancel();
  expect(test.cancel).toHaveBeenCalledWith("00000000-0000-4000-8000-000000000001");
  wait.resolve(cancelled);
  expect(await pending).toBe("cancelled");
  expect(test.controller.result.value).toEqual(cancelled);
  expect(test.writes).toEqual([true]);
});

it("does not start a native command cancelled while waiting in the application's save queue", async () => {
  const test = setup();
  const wait = deferred<undefined>();
  test.ports.execute = async (_snapshot, _mutates, operation) => { await wait.promise; return { kind: "completed", value: await operation(test.host) }; };
  const pending = test.controller.run({ kind: "capture" });
  await test.controller.cancel();
  wait.resolve(undefined);
  expect(await pending).toBe("cancelled");
  expect(test.run).not.toHaveBeenCalled();
});

it("preserves cancellation failure causes even if the command then completes", async () => {
  const test = setup();
  const wait = deferred<ProjectCommandOutput>();
  test.run.mockImplementationOnce(() => wait.promise);
  test.cancel.mockRejectedValueOnce(new Error("bridge disconnected"));
  const pending = test.controller.run({ kind: "capture" });
  await test.controller.cancel();
  expect(test.controller.problem.value).toMatch(/bridge disconnected/);
  wait.resolve(success);
  expect(await pending).toBe("completed");
  expect(test.controller.problem.value).toMatch(/bridge disconnected/);
});

it("discards late results and failures after a newer project session", async () => {
  for (const failure of [false, true]) {
    const test = setup();
    const wait = deferred<ProjectCommandOutput>();
    test.run.mockImplementationOnce(() => wait.promise);
    const pending = test.controller.run({ kind: "capture" });
    test.context.session++;
    if (failure) wait.reject(new Error("old native failure")); else wait.resolve(success);
    expect(await pending).toBe("discarded");
    expect(test.controller.result.value).toBeNull();
    expect(test.controller.problem.value).toBeNull();
    expect(test.notices).toEqual([]);
  }
});

it("retains original execution and reload causes with an actionable recovery step", async () => {
  const test = setup();
  test.ports.execute = async () => ({ kind: "failed", cause: new Error("disk full"), reloadCause: new Error("read failed") });
  expect(await test.controller.run({ kind: "capture" })).toBe("failed");
  expect(test.controller.problem.value).toMatch(/disk full.*read failed.*Reload/);
});

it("reports nonzero exits and deadlines while preserving original diagnostic output", async () => {
  const test = setup();
  test.run.mockResolvedValueOnce({ ...success, success: false, code: 9, stderr: "original capture failure" });
  expect(await test.controller.run({ kind: "capture" })).toBe("failed");
  expect(test.controller.result.value?.stderr).toBe("original capture failure");
  expect(test.controller.problem.value).toMatch(/original capture failure.*retry/);
  test.run.mockResolvedValueOnce({ ...success, success: false, code: null, timedOut: true });
  expect(await test.controller.run({ kind: "capture" })).toBe("failed");
  expect(test.controller.problem.value).toMatch(/five minutes.*retry/);
});

it("does not authorize apply after an unsuccessful preview or newer pending changes", async () => {
  const test = setup();
  const skills: ProjectAction = { kind: "skills", agents: [], preview: false };
  test.run.mockResolvedValueOnce({ ...success, success: false, code: 2, stderr: "missing project agents" });
  expect(await test.controller.run({ ...skills, preview: true })).toBe("failed");
  expect(test.controller.canApply(skills)).toBe(false);
  expect(await test.controller.run({ ...skills, preview: true })).toBe("completed");
  test.context.hasPendingChanges = true;
  expect(test.controller.canApply(skills)).toBe(false);
  expect(await test.controller.run(skills)).toBe("refused");
});

it("preserves both cancellation and command failures when stopping also fails", async () => {
  const test = setup();
  const wait = deferred<ProjectCommandOutput>();
  test.run.mockImplementationOnce(() => wait.promise);
  test.cancel.mockRejectedValueOnce(new Error("cancellation bridge failed"));
  const pending = test.controller.run({ kind: "capture" });
  await test.controller.cancel();
  wait.resolve({ ...success, success: false, code: 9, stderr: "original capture failure" });
  expect(await pending).toBe("failed");
  expect(test.controller.problem.value).toContain("original capture failure");
  expect(test.controller.problem.value).toContain("cancellation bridge failed");
});

it("reports read-only cancellation without claiming a project refresh", async () => {
  const test = setup();
  test.run.mockResolvedValueOnce(cancelled);
  expect(await test.controller.run({ kind: "base-status" })).toBe("cancelled");
  expect(test.writes).toEqual([false]);
  expect(test.controller.problem.value).not.toMatch(/refreshed/);
  expect(test.controller.problem.value).toMatch(/cancelled.*Inspect.*retry/);
});

it("explains a command stopped without an exit status", async () => {
  const test = setup();
  test.run.mockResolvedValueOnce({ ...success, success: false, code: null });
  expect(await test.controller.run({ kind: "base-status" })).toBe("failed");
  expect(test.controller.problem.value).toMatch(/stopped without an exit status.*retry/);
});

it("bounds the failure summary while retaining complete native diagnostics", async () => {
  const test = setup();
  const stderr = "original capture failure: " + "x".repeat(260_000);
  test.run.mockResolvedValueOnce({ ...success, success: false, code: 9, stderr, truncated: true });
  expect(await test.controller.run({ kind: "capture" })).toBe("failed");
  expect(test.controller.problem.value?.length).toBeLessThan(800);
  expect(test.controller.problem.value).toMatch(/original capture failure:.*diagnostics.*retry/);
  expect(test.controller.result.value?.stderr).toBe(stderr);
  expect(test.controller.result.value?.truncated).toBe(true);
});

it.each(["running", "completed", "failed"] as const)("ignores a retired request's late cancellation error while its successor is %s", async successorState => {
  const test = setup();
  let sequence = 0;
  test.ports.requestId = () => "request-" + String(++sequence);
  const first = deferred<ProjectCommandOutput>();
  const second = deferred<ProjectCommandOutput>();
  const cancellation = deferred<undefined>();
  test.run.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
  test.cancel.mockImplementationOnce(() => cancellation.promise);
  const original = test.controller.run({ kind: "base-status" });
  const cancelling = test.controller.cancel();
  first.resolve(success);
  expect(await original).toBe("completed");
  const successor = test.controller.run({ kind: "base-status" });
  expect(test.run.mock.calls.map(call => call[0])).toEqual(["request-1", "request-2"]);
  const output = successorState === "failed"
    ? { ...success, success: false, code: 9, stderr: "new command failure" }
    : { ...success, stdout: "new command output" };
  if (successorState !== "running") {
    second.resolve(output);
    expect(await successor).toBe(successorState);
  }
  const currentProblem = test.controller.problem.value;
  const currentOutput = test.controller.result.value;
  cancellation.reject(new Error("retired cancellation failure"));
  await cancelling;
  expect(test.controller.problem.value).toBe(currentProblem);
  expect(test.controller.result.value).toBe(currentOutput);
  expect(test.controller.busy.value).toBe(successorState === "running");
  if (successorState === "running") {
    second.resolve(output);
    expect(await successor).toBe("completed");
    expect(test.controller.problem.value).toBeNull();
  }
});
