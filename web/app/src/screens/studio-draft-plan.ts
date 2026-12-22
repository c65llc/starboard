// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { EditOp, Files } from "@c65llc/starboard-core";

export type StudioProperty = EditOp & { op: "set"; screen: string; path: string; key: string };

/** Keep the latest edit of each property in the order the designer made it. */
export function stageProperty(ops: StudioProperty[], next: StudioProperty): StudioProperty[] {
  return [...ops.filter(op => op.screen !== next.screen || op.path !== next.path || op.key !== next.key), next];
}

interface SavePlan {
  /** Each path's new text, or null for a generated page the edits leave obsolete. */
  writes: Record<string, string | null>;
  expected: Record<string, string | null>;
  generationProblem: string | null;
}

/** Plan one checked source and derived-output write without losing an accepted source edit if generation fails. */
export async function planDraftSave(original: Files, edits: Files, generate: (files: Files) => Promise<Record<string, string | null>>): Promise<SavePlan> {
  const changed: Record<string, string | null> = { ...edits };
  let generationProblem: string | null = null;
  try {
    const outputs = await generate({ ...original, ...edits });
    Object.assign(changed, outputs);
  } catch (error) {
    generationProblem = error instanceof Error ? error.message : String(error);
  }
  const writes = Object.fromEntries(Object.entries(changed).filter(([path, value]) => (original[path] ?? null) !== value));
  const expected = Object.fromEntries(Object.keys(writes).map(path => [path, original[path] ?? null]));
  return { writes, expected, generationProblem };
}
