// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { signal } from "@preact/signals";
import type { Files } from "@c65llc/starboard-core";
import type { Host } from "./host/host.ts";
import type { ProjectAction, ProjectCommandOutput } from "./host/project-commands.ts";
import type { ExternalOutcome } from "./state.ts";

/** Current project ownership, including a newer picker which has not loaded yet. */
export interface ProjectCommandContext {
  session: number;
  host: Host | null;
  files: Files;
  hasPendingChanges: boolean;
  isOpening?: boolean;
}

/** Injected application queue and ownership boundary. */
export interface ProjectCommandPorts {
  context(): ProjectCommandContext;
  execute<T>(snapshot: Files, mutates: boolean, operation: (host: Host) => Promise<T>): Promise<ExternalOutcome<T>>;
  notice(message: string): void;
  requestId?(): string;
}

type Outcome = "completed" | "failed" | "cancelled" | "discarded" | "refused" | "busy";
const AGENTS = new Set(["claude-code", "cursor", "copilot", "codex", "gemini", "aider"]);
const cancelledOutput: ProjectCommandOutput = { success: false, code: null, stdout: "", stderr: "", truncated: false, cancelled: true, timedOut: false };
function reason(cause: unknown): string { return cause instanceof Error ? cause.message : String(cause); }
function selector(action: ProjectAction): string | null {
  if (action.kind === "base-update") return "base:" + action.commit;
  if (action.kind === "skills") return "skills:" + JSON.stringify(action.agents);
  return null;
}
function applies(action: ProjectAction): boolean { return "preview" in action && !action.preview; }
function mutates(action: ProjectAction): boolean {
  return action.kind === "capture" || action.kind === "base-vendor" || applies(action);
}

/**
 * Own one native request and a snapshot-bound preview receipt. Errors and output
 * publish only into the session that started them. dispose cancels that request.
 */
export function createProjectCommandController(ports: ProjectCommandPorts) {
  const busy = signal(false);
  const problem = signal<string | null>(null);
  const result = signal<ProjectCommandOutput | null>(null);
  let disposed = false;
  let preview: { session: number; host: Host; files: Files; selector: string } | null = null;
  let active: { id: string; context: ProjectCommandContext; cancelled: boolean; started: boolean; cancelCause?: unknown } | null = null;
  function current(context: ProjectCommandContext): boolean {
    const now = ports.context();
    return !disposed && now.session === context.session && now.host === context.host;
  }
  function canApply(action: ProjectAction): boolean {
    const now = ports.context();
    return !busy.value && !now.hasPendingChanges && !now.isOpening && preview !== null && preview.session === now.session && preview.host === now.host && preview.files === now.files && preview.selector === selector(action);
  }
  async function cancel(): Promise<void> {
    const request = active;
    if (!request) return;
    request.cancelled = true;
    if (!request.started) return;
    try { await request.context.host?.projectCommands?.cancel(request.id); }
    catch (cause) {
      request.cancelCause = cause;
      if (active === request && current(request.context)) problem.value = "Could not cancel: " + reason(cause) + ". Wait for completion, then retry.";
    }
  }
  async function run(input: ProjectAction): Promise<Outcome> {
    if (busy.value) return "busy";
    const context = { ...ports.context() };
    const refuse = (message: string): Outcome => { problem.value = message; return "refused"; };
    if (disposed || context.host?.kind !== "tauri" || !context.host.canWrite || !context.host.projectCommands) return refuse("Open a writable project in the desktop app, then retry.");
    if (context.hasPendingChanges || context.isOpening) return refuse("Save or download pending changes and finish opening the project, then retry.");
    if (input.kind === "base-update" && !/^[0-9a-fA-F]{40}$/.test(input.commit)) return refuse("Enter an immutable 40-digit commit hash, then preview the update.");
    if (input.kind === "skills" && input.agents.some(agent => !AGENTS.has(agent))) return refuse("Select supported agents, then preview the installation.");
    if (applies(input) && !canApply(input)) return refuse("Preview these exact settings for the current project before applying them.");
    const config = context.files["starboard.yaml"];
    if (config === undefined) return refuse("The selected project has no starboard.yaml. Reopen the project and retry.");
    const action: ProjectAction = input.kind === "skills" ? { ...input, agents: [...input.agents] } : { ...input };
    const request = { id: ports.requestId?.() ?? crypto.randomUUID(), context, cancelled: false, started: false } as NonNullable<typeof active>;
    active = request;
    preview = null;
    busy.value = true;
    problem.value = null;
    result.value = null;
    try {
      const outcome = await ports.execute(context.files, mutates(action), async host => {
        if (request.cancelled || !current(context)) return { ...cancelledOutput };
        if (host !== context.host || !host.projectCommands) throw new Error("Project changed before execution; reopen it and retry.");
        request.started = true;
        return host.projectCommands.run(request.id, config, action);
      });
      if (!current(context) || outcome.kind === "discarded") return "discarded";
      if (outcome.kind === "refused") return refuse(outcome.message);
      if (outcome.kind === "failed") {
        problem.value = reason(outcome.cause) + (outcome.reloadCause === undefined ? "" : "; refresh failed: " + reason(outcome.reloadCause)) + ". Reload the project and retry.";
        return "failed";
      }
      result.value = outcome.value;
      if (outcome.kind === "reload-failed") {
        problem.value = "Command finished, but refresh failed: " + reason(outcome.cause) + ". Reload the project before continuing.";
        return "failed";
      }
      const output = outcome.value;
      if (output.cancelled) {
        problem.value = mutates(action) ? "Command cancelled. Project files were refreshed; inspect the output before retrying." : "Command cancelled. Inspect the output before retrying.";
        return "cancelled";
      }
      if (!output.success) {
        problem.value = output.timedOut ? "Command stopped after five minutes. Check project settings and retry." : ((output.stderr.length > 512 ? output.stderr.slice(0, 512) + "… See full diagnostics below" : output.stderr) || (output.code === null ? "Command stopped without an exit status" : "Command exited with status " + String(output.code))) + ". Check the named input or project setting and retry.";
        return "failed";
      }
      const key = selector(action);
      if (key && "preview" in action && action.preview) preview = { session: context.session, host: context.host, files: context.files, selector: key };
      if (request.cancelCause !== undefined) problem.value = "Could not cancel: " + reason(request.cancelCause) + ". Command finished; inspect the output before retrying.";
      return "completed";
    } catch (cause) {
      if (!current(context)) return "discarded";
      problem.value = "Command failed: " + reason(cause) + ". Reload the project and retry.";
      return "failed";
    } finally {
      if (current(context) && request.cancelCause !== undefined && !problem.value?.includes(reason(request.cancelCause))) {
        problem.value = (problem.value ? problem.value + " " : "") + "Cancellation also failed: " + reason(request.cancelCause) + ". Inspect the output and retry.";
      }
      if (active === request) { active = null; busy.value = false; }
    }
  }
  function reset(): void { if (!busy.value) { preview = null; result.value = null; problem.value = null; } }
  function dispose(): void { disposed = true; void cancel(); preview = null; }
  return { busy, problem, result, run, cancel, canApply, reset, dispose };
}
