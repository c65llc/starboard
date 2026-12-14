// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The one StarboardCore the app uses. Its worker starts on the first call;
// starboard.wasm and wasm_exec.js are served from <base>core/ (vite.config.ts
// copies them there and the service worker precaches them). The VS Code
// panel's embed build supplies its own: vite.config.embed.ts puts
// core-proxy.ts's getCore, the extension's core over postMessage, in place
// of this module.

import { createCore } from "@c65llc/starboard-core";
import type { EditOp, EditResult, Files } from "@c65llc/starboard-core";

import { previewWidget } from "./edits/preview-widget.ts";
import { editWithoutNewWidgetErrors } from "./edits/validate.ts";
import type { AuthoringCore } from "./edits/validate.ts";

let core: AuthoringCore | undefined;

export function getCore(): AuthoringCore {
  if (!core) {
    const client = createCore({ wasmUrl: new URL(`${import.meta.env.BASE_URL}core/starboard.wasm`, location.href) });
    core = {
      ...client,
      editValidated: (files, ops) => editWithoutNewWidgetErrors(client, files, ops),
      previewWidget: (files, ops, widget, theme) => previewWidget(client, files, ops, widget, theme),
    };
  }
  return core;
}

/**
 * dryEdit runs ops through core only to learn whether core allows them (the
 * canvas's dry runs): nothing is saved. The VS Code panel's core-proxy.ts
 * asks the extension, which keeps no such result as a change to write.
 */
export function dryEdit(files: Files, ops: EditOp[]): Promise<EditResult> {
  return editWithoutNewWidgetErrors(getCore(), files, ops);
}
