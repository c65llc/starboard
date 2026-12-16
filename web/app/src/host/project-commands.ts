// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

/** The native action vocabulary; no executable, shell string or destination path. */
export type ProjectAction =
  | { kind: "capture" | "base-status" | "base-fetch" | "base-vendor" }
  | { kind: "base-update"; commit: string; preview: boolean }
  | { kind: "skills"; agents: string[]; preview: boolean };

/** Bounded native diagnostics. Cancellation/deadlines can leave partial writes. */
export interface ProjectCommandOutput {
  success: boolean;
  code: number | null;
  stdout: string;
  stderr: string;
  truncated: boolean;
  cancelled: boolean;
  timedOut: boolean;
}

/** A registered desktop root's fixed commands; other host types omit this port. */
export interface ProjectCommands {
  /**
   * Run after native authorization and confirmation. requestId is a fresh UUID;
   * expectedConfig is the app's exact current starboard.yaml. Callers serialize
   * this with app writes and reload after mutating actions, including failure.
   */
  run(requestId: string, expectedConfig: string, action: ProjectAction): Promise<ProjectCommandOutput>;
  /** Cancel exactly this root/request pair; cancellation cannot undo writes. */
  cancel(requestId: string): Promise<void>;
}

/** Check native output before UI use, including contradictory success flags. */
export function isProjectCommandOutput(value: unknown): value is ProjectCommandOutput {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  const code = record["code"];
  if (!(code === null || (typeof code === "number" && Number.isInteger(code) && code >= -2_147_483_648 && code <= 2_147_483_647))) return false;
  if (typeof record["success"] !== "boolean" || typeof record["stdout"] !== "string" || typeof record["stderr"] !== "string" || typeof record["truncated"] !== "boolean" || typeof record["cancelled"] !== "boolean" || typeof record["timedOut"] !== "boolean") return false;
  return !record["success"] || (code === 0 && !record["cancelled"] && !record["timedOut"]);
}
