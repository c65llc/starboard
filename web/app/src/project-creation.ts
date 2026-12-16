// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { Host } from "./host/host.ts";

/** The current project intent, creation capability and unsaved-change guard. */
export interface ProjectCreationContext {
  session: number;
  canCreate: boolean;
  hasPendingChanges: boolean;
}

/** Host-specific selection/writes and application-owned opening/notification. */
export interface ProjectCreationPorts {
  context(): ProjectCreationContext;
  /**
   * Pick/create a destination. Browser adapters open their picker before awaiting
   * core and recheck current() after core returns, before writing.
   * Null or browser AbortError is picker cancellation.
   */
  create(platforms: string[], current: () => boolean): Promise<{ host: Host; warning: string | null } | null>;
  /**
   * Start opening synchronously, advancing project session before returning its
   * promise. Resolve true only if that same opening remains shown.
   */
  open(host: Host): Promise<boolean>;
  notice(message: string): void;
}

export type ProjectCreationOutcome = "created" | "created-unopened" | "cancelled" | "discarded" | "failed" | "refused" | "busy";

/**
 * createProjectCreation serializes requests and binds results to their project
 * intent. Open/close invalidates old picker, worker, filesystem and open results,
 * including errors and warnings.
 *
 * @param ports Host selection and state integration; open advances session synchronously.
 * @returns Read-only busy/problem signals, clearProblem(), and run(platforms).
 * @example const creation = createProjectCreation(ports); await creation.run(["web"]);
 */
export function createProjectCreation(ports: ProjectCreationPorts) {
  const busy = signal(false);
  const problem = signal<string | null>(null);

  async function run(platforms: string[]): Promise<ProjectCreationOutcome> {
    if (busy.value) return "busy";
    problem.value = null;
    const context = ports.context();
    if (!context.canCreate) {
      problem.value = "Create projects in the desktop app or an editable Chromium browser. Open one there and retry New Project.";
      return "refused";
    }
    if (context.hasPendingChanges) {
      problem.value = "Save or download your pending changes, then retry New Project.";
      return "refused";
    }
    if (platforms.some((platform) => !/^[a-z][a-z0-9-]*$/.test(platform))) {
      problem.value = "Each platform must use lower-case letters, digits and hyphens, starting with a letter. Fix Platforms and retry.";
      return "refused";
    }
    let ownedSession = context.session;
    let created: Host | null = null;
    const current = () => ports.context().session === ownedSession;
    const canContinue = () => {
      const latest = ports.context();
      return latest.session === ownedSession && latest.canCreate && !latest.hasPendingChanges;
    };
    busy.value = true;
    try {
      const result = await ports.create([...platforms], canContinue);
      if (!current()) return "discarded";
      if (!result) return "cancelled";
      created = result.host;
      if (!canContinue()) {
        problem.value = "Project created in " + (created.name || "the selected folder") + ". Save or download pending changes, then use Open Folder to open it.";
        return "created-unopened";
      }
      const opening = ports.open(created);
      ownedSession = ports.context().session;
      if (!(await opening) || !current()) return "discarded";
      if (result.warning) ports.notice(result.warning);
      return "created";
    } catch (cause) {
      if (!current()) return "discarded";
      if (cause instanceof DOMException && cause.name === "AbortError") return "cancelled";
      const reason = cause instanceof Error ? cause.message : String(cause);
      problem.value = created
        ? "Project files were created in " + (created.name || "the selected folder") + ", but opening failed: " + reason + ". Inspect that folder and use Open Folder to retry."
        : "Could not create the project: " + reason + ". Choose an empty writable folder and retry New Project.";
      // Opening may move the shell away from the form; keep its original error
      // visible in the current session as well.
      if (created) ports.notice(problem.value);
      return "failed";
    } finally {
      busy.value = false;
    }
  }

  return {
    busy: busy as ReadonlySignal<boolean>,
    problem: problem as ReadonlySignal<string | null>,
    clearProblem: () => { if (!busy.value) problem.value = null; },
    run,
  };
}
