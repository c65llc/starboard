// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Files, StarboardCore, Theme } from "@c65llc/starboard-core";
import type { ReadonlySignal, Signal } from "@preact/signals";
import type { Host } from "../host/host.ts";
import type { MenuCommand } from "../menu-commands.ts";
import type { Route } from "../router.ts";
import { wireframeExportTarget } from "./wireframe-export.ts";
import type { WireframeExportDocuments } from "./wireframe-export.ts";
import { createWireframeExportController } from "./wireframe-export-controller.ts";
import type { WireframeExportController, WireframeExportSnapshot } from "./wireframe-export-controller.ts";

/** The app signals the export binding reads; source snapshots are immutable. */
export interface WireframeExportState {
  host: ReadonlySignal<Pick<Host, "kind" | "exportSvg"> | null>;
  files: ReadonlySignal<Files>;
  model: ReadonlySignal<WireframeExportDocuments | null>;
  reads: ReadonlySignal<number>;
  notice: Signal<string | null>;
}

/** Lazy getters avoid starting a worker or reading the app during circular shell imports. */
export interface WireframeExportMenuPorts {
  state(): WireframeExportState;
  core(): Pick<StarboardCore, "render" | "renderWidget">;
  route(): Route;
  choice(): { screen: string; formFactor: string } | null;
  stateChoice(): { screen: string; state: string } | null;
  theme(): Theme | null;
}

/**
 * Bind one app's current view to a File menu command, retaining request ownership.
 * @param ports Stable app/core getters and reactive view choices.
 * @returns A reactive command reader and disposer, each scoped to this menu source.
 * @example const exports = createWireframeExportMenu(ports); exports.command();
 */
export function createWireframeExportMenu(ports: WireframeExportMenuPorts): { command(): MenuCommand; dispose(): void } {
  let controller: WireframeExportController | undefined;
  function snapshot(): WireframeExportSnapshot | undefined {
    const state = ports.state();
    const host = state.host.value;
    const files = state.files.value;
    const model = state.model.value;
    void state.reads.value;
    const target = wireframeExportTarget(model, ports.route(), ports.choice(), ports.stateChoice());
    const theme = ports.theme();
    if (!host || !target || ((host.kind === "tauri" || host.kind === "vscode") && !host.exportSvg)) return undefined;
    return { host, files, target, ...(theme ? { theme } : {}) };
  }
  return {
    command() {
      // Recomputing a menu must reuse its controller, so an older request cannot save later.
      controller ??= createWireframeExportController({ core: ports.core(), snapshot, notice: ports.state().notice });
      const current = controller;
      return { id: "export-wireframe-svg", label: "Export Wireframe SVG…", menu: "file", enabled: snapshot() !== undefined && !current.busy.value, run: () => { void current.run(); } };
    },
    dispose() { controller?.dispose(); controller = undefined; },
  };
}
