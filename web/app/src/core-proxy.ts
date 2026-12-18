// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The core of the VS Code extension's panel: a StarboardCore whose calls
// the extension answers with its own core for the project, so the panel
// and the editor read one model and the page starts no worker and runs no
// WebAssembly. The embed build (vite.config.embed.ts) puts this module's
// getCore in place of src/core.ts's. The extension passes core its own
// read of the project, never the files the page sends; it answers only
// the calls web/app makes (CORE_FNS), and the rest are refused here.

import type { EditOp, EditResult, FixResult, Files, LintResult, Model, Motion, RenderLayout, RenderReq, RenderResult, SceneDocument, ScopeResult, Theme, Walk } from "@c65llc/starboard-core";

import type { AuthoringCore } from "./edits/validate.ts";

import { getChannel, PanelError } from "./host/vscode.ts";
import type { Channel } from "./host/vscode.ts";
import type { CoreFn } from "./host/vscode-messages.ts";

function call<T>(channel: Channel, fn: CoreFn, args: unknown[]): Promise<T> {
  return channel.request<T>({ type: "core", fn, args });
}

function unavailable(fn: string): Promise<never> {
  return Promise.reject(new PanelError(`core.${fn} is not available in the editor's panel`));
}

/** proxyCore is a StarboardCore over channel: the calls web/app makes go to the extension, the rest refuse. */
export function proxyCore(channel: Channel): AuthoringCore {
  return {
    init: () => Promise.reject(new PanelError("New Project is unavailable in the editor panel. Use the desktop app or an editable browser to create a project, then open it in the editor.")),
    model: (files: Files) => call<Model>(channel, "model", [files]),
    lint: (files: Files, strict?: boolean) => call<LintResult>(channel, "lint", strict === undefined ? [files] : [files, strict]),
    edit: (files: Files, ops: EditOp[]) => call<EditResult>(channel, "edit", [files, ops]),
    // The host validates its candidate before granting a write; the page must not re-model it using an untrusted snapshot.
    editValidated: (files: Files, ops: EditOp[]) => call<EditResult>(channel, "edit", [files, ops]),
    previewWidget: (files: Files, ops: EditOp[], widget: string, theme?: Theme) =>
      call<string>(channel, "previewWidget", theme === undefined ? [files, ops, widget] : [files, ops, widget, theme]),
    fix: (files: Files) => call<FixResult>(channel, "fix", [files]),
    // The state is last, then the theme, so a render with one and no region sends "" for the region
    // (core reads "" as none), and one with a state and no theme sends null for the theme.
    render: (files: Files, screen: string, formFactor: string, region?: string, theme?: Theme, state?: string) =>
      call<string>(
        channel,
        "render",
        state ? [files, screen, formFactor, region ?? "", theme ?? null, state]
          : theme !== undefined ? [files, screen, formFactor, region ?? "", theme] : region === undefined ? [files, screen, formFactor] : [files, screen, formFactor, region],
      ),
    playMotion: (files: Files, theme?: Theme) => call<Motion>(channel, "playMotion", theme === undefined ? [files] : [files, theme]),
    walkthrough: (files: Files, flow: string, formFactor: string, theme?: Theme) =>
      call<Walk>(channel, "walkthrough", theme === undefined ? [files, flow, formFactor] : [files, flow, formFactor, theme]),
    scope: (files: Files) => call<ScopeResult>(channel, "scope", [files]),
    renderMany: (files: Files, reqs: RenderReq[], theme?: Theme) =>
      call<RenderResult[]>(channel, "renderMany", theme === undefined ? [files, reqs] : [files, reqs, theme]),
    renderLayout: (files: Files, screen: string, formFactor: string, theme?: Theme, state?: string) =>
      call<RenderLayout>(
        channel,
        "renderLayout",
        state ? [files, screen, formFactor, theme ?? null, state] : theme === undefined ? [files, screen, formFactor] : [files, screen, formFactor, theme],
      ),
    renderWidget: (files: Files, widget: string, theme?: Theme) =>
      call<string>(channel, "renderWidget", theme === undefined ? [files, widget] : [files, widget, theme]),
    renderWidgetLayout: (files: Files, widget: string, theme?: Theme) =>
      call<RenderLayout>(channel, "renderWidgetLayout", theme === undefined ? [files, widget] : [files, widget, theme]),
    scene: (files: Files, screen: string, formFactor: string, theme?: Theme) =>
      call<SceneDocument>(channel, "scene", theme === undefined ? [files, screen, formFactor] : [files, screen, formFactor, theme]),
    widgetScene: (files: Files, widget: string, theme?: Theme) =>
      call<SceneDocument>(channel, "widgetScene", theme === undefined ? [files, widget] : [files, widget, theme]),
    format: () => unavailable("format"),
    generate: () => unavailable("generate"),
    agentTools: () => unavailable("agentTools"),
    agentCall: () => unavailable("agentCall"),
    linkWidget: (files: Files, widget: string) => call<EditResult>(channel, "linkWidget", [files, widget]),
    close: () => undefined,
  };
}

/** dryEdit asks the extension's core whether ops are allowed; the extension never lets the page write its result. */
export function dryEdit(files: Files, ops: EditOp[]): Promise<EditResult> {
  return call<EditResult>(getChannel(), "dryEdit", [files, ops]);
}

let core: AuthoringCore | undefined;

/** getCore is the panel's one core, over the page's channel to the extension. */
export function getCore(): AuthoringCore {
  core ??= proxyCore(getChannel());
  return core;
}
