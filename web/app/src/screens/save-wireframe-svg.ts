// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Host } from "../host/host.ts";
import type { WireframeSvg } from "./wireframe-export.ts";

/** How a wireframe export left the app; a browser download has only been started. */
export type WireframeSaveOutcome = "saved" | "downloaded" | "cancelled";

/** A save boundary failed; the message names the next step and retains its cause. */
export class WireframeSaveError extends Error {
  override name = "WireframeSaveError";
}

/**
 * Save canonical SVG through a shell's dialog or start a browser download.
 * @param host Current host's save capability; project-write permission is irrelevant.
 * @param wireframe Renderer text, MIME type and a safe suggested SVG basename.
 * @returns Saved, download started, or cancelled; never changes project files/history.
 * @throws WireframeSaveError with the original save/download cause and recovery step.
 * @example await saveWireframeSvg(host, await renderWireframeExport(core, files, target))
 */
export async function saveWireframeSvg(
  host: Pick<Host, "kind" | "exportSvg">,
  wireframe: WireframeSvg,
): Promise<WireframeSaveOutcome> {
  if (!/^[\p{L}\p{N}_-][\p{L}\p{N}._-]*\.svg$/iu.test(wireframe.filename)) {
    throw new WireframeSaveError("Could not save the wireframe SVG: its suggested filename is invalid. Select the document again and retry Export Wireframe SVG.");
  }
  try {
    if (host.exportSvg) {
      const saved = await host.exportSvg(wireframe.filename, wireframe.text);
      if (typeof saved !== "boolean") throw new WireframeSaveError("Could not confirm the SVG save. Check the destination and reopen the app before retrying Export Wireframe SVG.");
      return saved ? "saved" : "cancelled";
    }
    if (host.kind === "tauri" || host.kind === "vscode") {
      throw new WireframeSaveError("Could not save the wireframe SVG: this shell has no save dialog connection. Reopen the app and retry Export Wireframe SVG.");
    }
    const url = URL.createObjectURL(new Blob([wireframe.text], { type: wireframe.mimeType }));
    let anchor: HTMLAnchorElement | undefined;
    try {
      anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = wireframe.filename;
      anchor.hidden = true;
      document.body.append(anchor);
      anchor.click();
    } finally {
      anchor?.remove();
      // Browsers may consume the blob after click returns; match project downloads.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
    return "downloaded";
  } catch (cause) {
    if (cause instanceof WireframeSaveError) throw cause;
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new WireframeSaveError(`Could not save the wireframe SVG: ${detail}. Check the destination or browser download settings and retry Export Wireframe SVG.`, { cause });
  }
}
