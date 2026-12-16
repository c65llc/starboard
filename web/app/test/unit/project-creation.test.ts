// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";
import { createProjectCreation } from "../../src/project-creation.ts";
import type { ProjectCreationPorts } from "../../src/project-creation.ts";
import { createMemoryHost } from "../../src/host/memory.ts";

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (cause: Error) => void = () => undefined;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function setup() {
  const context = { session: 1, canCreate: true, hasPendingChanges: false };
  const host = createMemoryHost({ "starboard.yaml": "version: 1\n" }, { name: "new-app" });
  const created: string[][] = [];
  const opened: string[] = [];
  const notices: string[] = [];
  const ports: ProjectCreationPorts = {
    context: () => ({ ...context }),
    create: async (platforms, current) => {
      expect(current()).toBe(true);
      created.push(platforms);
      return { host, warning: null };
    },
    open: async (project) => { context.session++; opened.push(project.name); return true; },
    notice: (message) => { notices.push(message); },
  };
  const controller = createProjectCreation(ports);
  return { context, host, created, opened, notices, ports, controller };
}

describe("project creation lifecycle", () => {
  it("creates and opens with an isolated platform selection and returns a Recent warning only to its own session", async () => {
    const test = setup();
    const wait = deferred<{ host: typeof test.host; warning: string }>();
    let chosen: string[] = [];
    test.ports.create = (platforms) => { chosen = platforms; return wait.promise; };
    const platforms = ["web", "custom-app"];
    const pending = test.controller.run(platforms);
    platforms.push("ios");
    expect(chosen).toEqual(["web", "custom-app"]);
    expect(test.controller.busy.value).toBe(true);
    wait.resolve({ host: test.host, warning: "Recent storage unavailable. Use Open Folder later." });
    expect(await pending).toBe("created");
    expect(test.opened).toEqual(["new-app"]);
    expect(test.notices).toEqual(["Recent storage unavailable. Use Open Folder later."]);
    expect(test.controller.busy.value).toBe(false);
  });

  it.each(["Web", "../web", "", "web,ios"])("refuses invalid platform %s before a picker is called", async (platform) => {
    const test = setup();
    expect(await test.controller.run([platform])).toBe("refused");
    expect(test.created).toEqual([]);
    expect(test.controller.problem.value).toMatch(/platform.*lower-case/);
  });

  it("refuses unavailable creation and pending changes with a next step", async () => {
    const test = setup();
    test.context.canCreate = false;
    expect(await test.controller.run([])).toBe("refused");
    expect(test.controller.problem.value).toMatch(/desktop|Chromium/);
    test.context.canCreate = true;
    test.context.hasPendingChanges = true;
    expect(await test.controller.run([])).toBe("refused");
    expect(test.controller.problem.value).toMatch(/Save|download/);
    expect(test.created).toEqual([]);
  });

  it("locks out duplicate requests until the active creation finishes", async () => {
    const test = setup();
    const wait = deferred<null>();
    let count = 0;
    test.ports.create = () => { count++; return wait.promise; };
    const pending = test.controller.run([]);
    expect(await test.controller.run(["web"])).toBe("busy");
    expect(count).toBe(1);
    wait.resolve(null);
    expect(await pending).toBe("cancelled");
    expect(test.opened).toEqual([]);
  });

  it("ignores a late creation after another open or close intent, even before its new host loads", async () => {
    const test = setup();
    const wait = deferred<{ host: typeof test.host; warning: null }>();
    let current = () => true;
    test.ports.create = (_platforms, guard) => { current = guard; return wait.promise; };
    const pending = test.controller.run(["web"]);
    test.context.session++;
    expect(current()).toBe(false);
    wait.resolve({ host: test.host, warning: null });
    expect(await pending).toBe("discarded");
    expect(test.opened).toEqual([]);
    expect(test.notices).toEqual([]);
    expect(test.controller.problem.value).toBeNull();
  });

  it("suppresses late creation failures belonging to an older session", async () => {
    const test = setup();
    const wait = deferred<null>();
    test.ports.create = () => wait.promise;
    const pending = test.controller.run([]);
    test.context.session++;
    wait.reject(new Error("old disk failure"));
    expect(await pending).toBe("discarded");
    expect(test.controller.problem.value).toBeNull();
  });

  it("never opens over pending changes made while the destination was being created", async () => {
    const test = setup();
    const wait = deferred<{ host: typeof test.host; warning: null }>();
    test.ports.create = () => wait.promise;
    const pending = test.controller.run([]);
    test.context.hasPendingChanges = true;
    wait.resolve({ host: test.host, warning: null });
    expect(await pending).toBe("created-unopened");
    expect(test.opened).toEqual([]);
    expect(test.controller.problem.value).toMatch(/created.*Save.*Open Folder/);
  });

  it("does not publish warning or navigation success if opening was superseded", async () => {
    const test = setup();
    const opening = deferred<boolean>();
    test.ports.open = () => { test.context.session++; return opening.promise; };
    const pending = test.controller.run([]);
    await Promise.resolve();
    test.context.session++;
    opening.resolve(false);
    expect(await pending).toBe("discarded");
    expect(test.notices).toEqual([]);
  });

  it("does not publish a late open failure into a newer session", async () => {
    const test = setup();
    const opening = deferred<boolean>();
    test.ports.open = () => { test.context.session++; return opening.promise; };
    const pending = test.controller.run([]);
    await Promise.resolve();
    test.context.session++;
    opening.reject(new Error("old open failure"));
    expect(await pending).toBe("discarded");
    expect(test.controller.problem.value).toBeNull();
    expect(test.notices).toEqual([]);
  });

  it("preserves an open failure and explains that the starter files already exist", async () => {
    const test = setup();
    test.ports.open = () => { test.context.session++; return Promise.reject(new Error("read permission revoked")); };
    expect(await test.controller.run([])).toBe("failed");
    expect(test.controller.problem.value).toMatch(/created.*read permission revoked.*Open Folder/);
  });

  it("treats picker cancellation as no error and preserves original creation errors with recovery", async () => {
    const test = setup();
    test.ports.create = () => Promise.reject(new DOMException("cancelled", "AbortError"));
    expect(await test.controller.run([])).toBe("cancelled");
    expect(test.controller.problem.value).toBeNull();
    test.ports.create = () => Promise.reject(new Error("disk quota exceeded"));
    expect(await test.controller.run([])).toBe("failed");
    expect(test.controller.problem.value).toMatch(/disk quota exceeded.*retry/);
    test.controller.clearProblem();
    expect(test.controller.problem.value).toBeNull();
  });
});
