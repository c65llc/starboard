// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { effect, signal } from "@preact/signals";
import type { ReadonlySignal, Signal } from "@preact/signals";
import type { Files, StarboardCore, Theme } from "@c65llc/starboard-core";
import type { Host } from "../host/host.ts";
import { renderWireframeExport } from "./wireframe-export.ts";
import type { WireframeExportTarget } from "./wireframe-export.ts";
import { saveWireframeSvg } from "./save-wireframe-svg.ts";
import type { WireframeSaveOutcome } from "./save-wireframe-svg.ts";

/** The immutable source, document, theme and save host currently shown by one app. */
export interface WireframeExportSnapshot {
  readonly host: Pick<Host, "kind" | "exportSvg">;
  readonly files: Files;
  readonly target: WireframeExportTarget;
  readonly theme?: Theme;
}

/** An export completed, was superseded, or reported an actionable failure. */
export type WireframeExportOutcome = WireframeSaveOutcome | "discarded" | "failed";

/** The app-owned dependencies of one controller; no singleton or global request state. */
export interface WireframeExportPorts {
  core: Pick<StarboardCore, "render" | "renderWidget">;
  /** Read all relevant reactive signals, including route, project/read, source, target and theme. */
  snapshot(): WireframeExportSnapshot | undefined;
  notice: Signal<string | null>;
}

/** A controller's status and lifecycle, independent of project writes and undo history. */
export interface WireframeExportController {
  readonly busy: ReadonlySignal<boolean>;
  /** Export the current snapshot; superseded work never starts a save or replaces a newer notice. */
  run(): Promise<WireframeExportOutcome>;
  /** Stop tracking the app and discard pending/future completions; safe to call again. */
  dispose(): void;
}

/**
 * Create one app's export controller with request and notice ownership.
 * @param ports Canonical core, reactive immutable snapshot reader and app notice signal.
 * @returns The export action, its busy signal and a disposer for the app's lifecycle.
 * @example const exports = createWireframeExportController({core, snapshot: currentExport, notice});
 */
export function createWireframeExportController(ports: WireframeExportPorts): WireframeExportController {
  const busy = signal(false);
  let latestRequest = 0;
  let noticeRevision = 0;
  let isDisposed = false;
  const stopSnapshot = effect(() => {
    ports.snapshot();
    // A change away and back must still invalidate an earlier async response.
    latestRequest++;
    busy.value = false;
  });
  const stopNotice = effect(() => { void ports.notice.value; noticeRevision++; });

  async function run(): Promise<WireframeExportOutcome> {
    if (isDisposed) return "discarded";
    const request = ++latestRequest;
    const snapshot = ports.snapshot();
    if (!snapshot) { busy.value = false; return "discarded"; }
    const noticeAtStart = noticeRevision;
    const isCurrent = () => !isDisposed && request === latestRequest;
    busy.value = true;
    try {
      const svg = await renderWireframeExport(ports.core, snapshot.files, snapshot.target, snapshot.theme);
      if (!isCurrent()) return "discarded";
      const outcome = await saveWireframeSvg(snapshot.host, svg);
      if (!isCurrent()) return "discarded";
      if (noticeRevision === noticeAtStart && outcome !== "cancelled") {
        ports.notice.value = outcome === "saved" ? `Saved ${svg.filename}.` : `SVG download started: ${svg.filename}.`;
      }
      return outcome;
    } catch (error) {
      if (!isCurrent()) return "discarded";
      // Render/save boundaries retain their original causes and recovery steps.
      if (noticeRevision === noticeAtStart) ports.notice.value = error instanceof Error ? error.message : `Could not export the SVG: ${String(error)}. Retry Export Wireframe SVG.`;
      return "failed";
    } finally {
      if (request === latestRequest) busy.value = false;
    }
  }

  return {
    busy,
    run,
    dispose() {
      if (isDisposed) return;
      isDisposed = true;
      latestRequest++;
      stopSnapshot(); stopNotice();
      busy.value = false;
    },
  };
}
