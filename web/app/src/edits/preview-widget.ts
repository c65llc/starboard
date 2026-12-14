// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { EditOp, Files, StarboardCore, Theme } from "@c65llc/starboard-core";
import { editWithoutNewWidgetErrors } from "./validate.ts";

/**
 * previewWidget validates candidate edits and renders their widget without writes.
 * @param core The host's pure validation and rendering facade.
 * @param files The authoritative source snapshot; it remains unchanged.
 * @param ops Candidate operations, using the existing edit vocabulary.
 * @param widget The widget to render after applying the candidate in memory.
 * @param theme Existing appearance/density choices, or the normal base context.
 * @returns The candidate's SVG. No candidate is registered as writable.
 * @throws The original validation or rendering error, without replacing its cause.
 * @example await previewWidget(core, files, operations, "note-row", { modes: {} });
 */
export async function previewWidget(
  core: Pick<StarboardCore, "edit" | "lint" | "model" | "renderWidget">,
  files: Files, ops: EditOp[], widget: string, theme?: Theme,
): Promise<string> {
  const candidate = await editWithoutNewWidgetErrors(core, files, ops);
  return core.renderWidget({ ...files, ...candidate.files }, widget, theme);
}
