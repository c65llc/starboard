// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { ProjectAction } from "./host/project-commands.ts";

export type ProjectCommandDialogKind = "capture" | "base" | "skills";
/** Build fixed actions from dialog fields; command controllers validate the data. */
export function commandDialogActions(kind: ProjectCommandDialogKind, commit: string, agents: string[]): { run?: ProjectAction; preview?: ProjectAction; apply?: ProjectAction } {
  if (kind === "capture") return { run: { kind: "capture" } };
  if (kind === "base") return { preview: { kind: "base-update", commit: commit.trim(), preview: true }, apply: { kind: "base-update", commit: commit.trim(), preview: false } };
  return { preview: { kind: "skills", agents: [...agents], preview: true }, apply: { kind: "skills", agents: [...agents], preview: false } };
}
