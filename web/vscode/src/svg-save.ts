// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import * as vscode from "vscode";

import type { Files } from "@c65llc/starboard-core";
import { checkToExtension } from "@c65llc/starboard-app/src/host/vscode-messages.ts";

import type { SvgExportGrant } from "./svg-export-log.ts";

/** SvgSaveContext supplies the project location and authoritative current sources. */
export interface SvgSaveContext {
  root: vscode.Uri;
  readSources(): Promise<Files>;
}

/** SvgSaveDialog chooses a destination through the editor, never through the page. */
export type SvgSaveDialog = (options: vscode.SaveDialogOptions) => Thenable<vscode.Uri | undefined>;

/** SvgSaveError preserves an export refusal or original dialog/read/write cause. */
export class SvgSaveError extends Error {
  override name = "SvgSaveError";
}

const changed = (): SvgSaveError => new SvgSaveError(
  "Could not export the SVG because the project changed. Select the current document and retry Export Wireframe SVG.",
);

function isPotentialDestination(opened: vscode.Uri, destination: vscode.Uri): boolean {
  // Filesystem casing and Unicode normalization can give one dirty file more
  // than one URI spelling. Preserve provider identity and guard portable aliases.
  return opened.scheme === destination.scheme && opened.authority === destination.authority &&
    opened.query === destination.query && opened.fragment === destination.fragment &&
    opened.path.normalize("NFC").toUpperCase() === destination.path.normalize("NFC").toUpperCase();
}

/**
 * Save exact renderer UTF-8 through VS Code's user-selected SVG destination.
 * @param context Project root and a fresh authoritative source reader.
 * @param filename Safe suggested SVG basename, never a destination URI.
 * @param svg Exact renderer text whose authorization has already been consumed.
 * @param grant Current renderer/source authorization, rechecked after the dialog.
 * @param chooseDestination Editor dialog; injectable for headless boundary tests.
 * @returns True after writing, false after user cancellation.
 * @throws SvgSaveError for invalid/stale data, dirty buffers or original IO failures.
 * @example await saveSvgExport(context, filename, svg, grant)
 */
export async function saveSvgExport(
  context: SvgSaveContext,
  filename: string,
  svg: string,
  grant: SvgExportGrant,
  chooseDestination: SvgSaveDialog = options => vscode.window.showSaveDialog(options),
): Promise<boolean> {
  const checked = checkToExtension({ type: "exportSvg", id: 0, filename, svg });
  if (!checked.ok) {
    throw new SvgSaveError(`Could not export the SVG: ${checked.error}. Select the current document and retry Export Wireframe SVG.`);
  }
  try {
    if (!grant.isCurrent(await context.readSources())) throw changed();
    const destination = await chooseDestination({
      defaultUri: vscode.Uri.joinPath(context.root, filename),
      filters: { SVG: ["svg"] },
      saveLabel: "Export SVG",
    });
    if (!destination) return false;
    if (!destination.path.toLowerCase().endsWith(".svg")) {
      throw new SvgSaveError("Could not export the SVG: the destination must end in .svg. Choose an SVG file and retry Export Wireframe SVG.");
    }
    if (!grant.isCurrent(await context.readSources())) throw changed();
    if (vscode.workspace.textDocuments.some(document => document.isDirty && isPotentialDestination(document.uri, destination))) {
      throw new SvgSaveError("Could not export the SVG because the destination or a case-equivalent path has unsaved editor changes. Save that buffer or choose another destination, then retry Export Wireframe SVG.");
    }
    await vscode.workspace.fs.writeFile(destination, new TextEncoder().encode(svg));
    return true;
  } catch (cause) {
    if (cause instanceof SvgSaveError) throw cause;
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new SvgSaveError(`Could not export the SVG: ${detail}. Check the project and destination, then retry Export Wireframe SVG.`, { cause });
  }
}
