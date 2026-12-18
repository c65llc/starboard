// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Files, Screen, StarboardCore, Theme, Widget } from "@c65llc/starboard-core";
import type { Route } from "../router.ts";

/** The document identity used for a whole screen or standalone widget export. */
export type WireframeExportTarget =
  | { kind: "screen"; id: string; formFactor: string; state?: string }
  | { kind: "widget"; id: string };

/** The model fields needed to resolve the document currently shown. */
export interface WireframeExportDocuments {
  screens: readonly (Pick<Screen, "id" | "formFactors"> & Partial<Pick<Screen, "states">>)[];
  widgets: readonly Pick<Widget, "id">[];
}

/** A rendered SVG for the host's save boundary; no project path or write operation. */
export interface WireframeSvg {
  filename: string;
  mimeType: "image/svg+xml";
  text: string;
}

/** WireframeExportError preserves a render failure and names the next export step. */
export class WireframeExportError extends Error {
  override name = "WireframeExportError";
}

/**
 * Resolve the shown screen/form factor or whole widget, including inherited ones.
 * @param documents Current model identities, or null while no model is loaded.
 * @param currentRoute Current app route; other views have no export target.
 * @param choice Screen form-factor choice, with the same first-factor fallback as the canvas.
 * @param stateChoice Screen state choice, with the canvas's fallback: a state the screen no longer declares, or its first, is none.
 * @returns A valid current target, or undefined to disable the menu command.
 */
export function wireframeExportTarget(
  documents: WireframeExportDocuments | null,
  currentRoute: Route,
  choice: { screen: string; formFactor: string } | null,
  stateChoice: { screen: string; state: string } | null = null,
): WireframeExportTarget | undefined {
  if (!documents) return undefined;
  if (currentRoute.name === "widgets") {
    return documents.widgets.some(widget => widget.id === currentRoute.widget) ? { kind: "widget", id: currentRoute.widget } : undefined;
  }
  if (currentRoute.name !== "screens") return undefined;
  const screen = currentRoute.screen === undefined ? documents.screens[0] : documents.screens.find(screen => screen.id === currentRoute.screen);
  if (!screen) return undefined;
  const formFactor = choice?.screen === screen.id && screen.formFactors.includes(choice.formFactor) ? choice.formFactor : screen.formFactors[0];
  if (!formFactor) return undefined;
  const states = screen.states ?? [];
  const state = stateChoice?.screen === screen.id && states.indexOf(stateChoice.state) > 0 ? stateChoice.state : "";
  return state ? { kind: "screen", id: screen.id, formFactor, state } : { kind: "screen", id: screen.id, formFactor };
}

/**
 * Render exactly the SVG the CLI would produce; never writes files or changes selection.
 * @param core The canonical renderer, supplied by the caller's worker/core port.
 * @param files Current project source snapshot.
 * @param target Whole screen/form factor (and state, if not its first) or widget to render.
 * @param theme Current wireframe theme; omitted means the neutral wireframe.
 * @returns Original SVG text, MIME type and a safe suggested basename for saving.
 * @throws WireframeExportError for missing fields or a render failure, with the original cause.
 * @example await renderWireframeExport(core, files, {kind: "widget", id: "toolbar"})
 */
export async function renderWireframeExport(
  core: Pick<StarboardCore, "render" | "renderWidget">,
  files: Files,
  target: WireframeExportTarget,
  theme?: Theme,
): Promise<WireframeSvg> {
  if (!target.id || (target.kind === "screen" && !target.formFactor)) {
    throw new WireframeExportError("Could not select a wireframe to export. Open a screen with a form factor or a widget definition and retry Export Wireframe SVG.");
  }
  try {
    // A screen's fourth argument is a region highlight, not the theme.
    const text = target.kind === "screen"
      ? await (target.state ? core.render(files, target.id, target.formFactor, undefined, theme, target.state) : core.render(files, target.id, target.formFactor, undefined, theme))
      : await core.renderWidget(files, target.id, theme);
    const suffix = target.kind === "screen" ? target.formFactor : "widget";
    // A state goes between the id and the form factor; "~", which generate's file names use, is not a safe save name on every host.
    const name = target.kind === "screen" && target.state ? `${target.id}.${target.state}` : target.id;
    const filename = `${name}.${suffix}.svg`.replace(/[^\p{L}\p{N}._-]/gu, "-").replace(/^\.+/u, "");
    return { filename, mimeType: "image/svg+xml", text };
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new WireframeExportError(`Could not render the wireframe SVG: ${detail}. Check the selected document and retry Export Wireframe SVG.`, { cause });
  }
}
