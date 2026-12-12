// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Diagnostic, EditOp, EditResult, Files, StarboardCore } from "@c65llc/starboard-core";

/** A definition edit introduced errors; no authoring files may be committed. */
export class InvalidWidgetEdit extends Error {
  override name = "InvalidWidgetEdit";

  readonly diagnostics: readonly Diagnostic[];

  constructor(diagnostics: readonly Diagnostic[]) {
    super(diagnostics.map(d => `${d.rule} at ${d.path || d.file}: ${d.message}`).join("; ") + " Fix the widget properties and try again.");
    this.diagnostics = diagnostics;
  }
}

/** Source identity survives formatting and changes to contextual suggestions. */
function identity(d: Diagnostic): string {
  return JSON.stringify([d.rule, d.file, d.path]);
}

/**
 * editWithoutNewWidgetErrors checks a widget edit against the same source's lint
 * before returning its canonical files. Existing errors and new warnings remain
 * editable; new errors refuse the whole transaction. No source is mutated.
 * Screen edits retain core's existing semantics, including source repair.
 *
 * Call with the queued source snapshot; extension hosts use their own read.
 * Core/lint failures propagate unchanged. InvalidWidgetEdit carries each new
 * error and an actionable message. Dry runs use this same check without writing.
 */
export async function editWithoutNewWidgetErrors(
  core: Pick<StarboardCore, "edit" | "lint">,
  files: Files,
  ops: EditOp[],
): Promise<EditResult> {
  const result = await core.edit(files, ops);
  if (!ops.some(op => (op.widget !== undefined && op.widget !== "") || op.op === "addWidget")) return result;
  const before = await core.lint(files);
  const remaining = new Map<string, number>();
  for (const d of before.diagnostics) {
    if (d.severity !== "error") continue;
    const key = identity(d);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  const introduced = result.diagnostics.filter(d => {
    if (d.severity !== "error") return false;
    const key = identity(d);
    const count = remaining.get(key) ?? 0;
    if (count === 0) return true;
    remaining.set(key, count - 1);
    return false;
  });
  if (introduced.length > 0) throw new InvalidWidgetEdit(introduced);
  return result;
}
