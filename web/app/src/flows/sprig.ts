// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The description's editor: SprigEdit, which shows Markdown as it reads
// and keeps it as plain Markdown. Loaded on first use. It is mounted in a
// shadow root with a linked stylesheet (sprig.css), so its styles and the
// app's stay apart and the pages' style-src 'self' holds. Its core is
// WebAssembly, fetched beside the app's own chunks.

import DOMPurify from "dompurify";
import MarkdownIt from "markdown-it";
import { createRichMode, createToolbarCore, initEditorCore } from "@sprigedit/editor";
import { mountMarkdownEditor } from "@sprigedit/markdown-editor/mount";

import { wholeRef } from "./refs.ts";
import type { RefSyntax } from "./refs.ts";
import stylesheet from "./sprig.css?url";

export interface DescriptionEditorOptions {
  text: string;
  label: string;
  placeholder: string;
  syntax: RefSyntax;
  /** The references to offer once typed follows an @. */
  complete(typed: string): readonly string[];
  /** The user changed the text; never called for a set. */
  onChange(text: string): void;
}

export interface DescriptionEditor {
  /** set shows text, the file's, unless it is what the editor holds already. */
  set(text: string): void;
  destroy(): void;
}

const markdown = new MarkdownIt({ html: false });

/** linked puts the stylesheet into root and resolves once it is there: the editor measures itself as it mounts. */
function linked(root: ShadowRoot): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = stylesheet;
    link.onload = () => resolve();
    link.onerror = () => reject(new Error("its stylesheet could not be read"));
    root.replaceChildren(link);
  });
}

/** mount puts the editor, holding opts.text, into a shadow root on host. */
export async function mount(host: HTMLElement, opts: DescriptionEditorOptions): Promise<DescriptionEditor> {
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  await Promise.all([initEditorCore(), linked(root)]);
  const page = document.createElement("div");
  page.className = "au-md-editor";
  root.append(page);

  let value = opts.text;
  const fixed = {
    mode: "rich",
    "aria-label": opts.label,
    placeholder: opts.placeholder,
    rich: createRichMode((source) => DOMPurify.sanitize(markdown.render(source))),
    toolbar: createToolbarCore(),
    sigils: [{ sigil: "@", pattern: wholeRef(opts.syntax) }],
    mentionSources: [{ sigil: "@", nameCharacters: ".#/~", options: opts.complete }],
    onChange: (text: string) => {
      if (text === value) return;
      value = text;
      opts.onChange(text);
    },
  } as const;
  const editor = mountMarkdownEditor(page, { ...fixed, value });
  return {
    set(text) {
      // A save trims the text; that must not take the line being typed from under the cursor.
      if (text.trim() === value.trim()) return;
      value = text;
      editor.update({ ...fixed, value });
    },
    destroy: () => editor.destroy(),
  };
}
