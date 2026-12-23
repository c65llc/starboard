// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What sprig.ts uses of @sprigedit/markdown-editor/mount (see editor.d.ts).

declare const part: unique symbol;
export interface RichModeOptions {
  readonly [part]: "rich";
}
export interface ToolbarOptions {
  readonly [part]: "toolbar";
}

export interface MarkdownEditorOptions {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly mode?: "source" | "visual" | "rich";
  readonly placeholder?: string;
  readonly "aria-label"?: string;
  readonly sigils?: readonly { readonly sigil: string; readonly pattern: RegExp }[];
  readonly mentionSources?: readonly {
    readonly sigil: string;
    readonly nameCharacters?: string;
    readonly options: (query: string) => readonly string[];
  }[];
  readonly rich?: RichModeOptions;
  readonly toolbar?: ToolbarOptions;
}

export interface MarkdownEditorController {
  update(options: MarkdownEditorOptions): void;
  destroy(): void;
}

export function mountMarkdownEditor(host: HTMLElement, options: MarkdownEditorOptions): MarkdownEditorController;
