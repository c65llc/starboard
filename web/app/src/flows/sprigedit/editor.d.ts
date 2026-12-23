// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What sprig.ts uses of @sprigedit/editor. The package ships TypeScript
// sources, which this project's stricter options would report on, so
// tsconfig.json's paths read its types from here.

import type { RichModeOptions, ToolbarOptions } from "./mount.ts";

export function initEditorCore(): Promise<unknown>;
export function createRichMode(renderBlock: (source: string) => string): RichModeOptions;
export function createToolbarCore(): ToolbarOptions;
