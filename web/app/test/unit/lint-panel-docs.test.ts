// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

// A finding's rule page: a link in the browser, and in the desktop app,
// whose window opens no web page, its address to copy (D16).

import type { Diagnostic } from "@c65llc/starboard-core";
import { h, render } from "preact";
import { afterEach, expect, it } from "vitest";

import type { Host } from "../../src/host/host.ts";
import { app } from "../../src/store.ts";
import { Findings } from "../../src/views/LintPanel.tsx";

const docs = "https://starboard.uijig.com/rules/flow-ref/";
const finding = { rule: "flow-ref", severity: "error", file: "a.md", path: "", message: "No such screen.", docs } as Diagnostic;
const host = app.host.value;
const draw = (kind: Host["kind"]) => {
  app.host.value = { kind } as Host;
  render(h(Findings, { diagnostics: [finding] }), document.body);
};

afterEach(() => {
  render(null, document.body);
  app.host.value = host;
});

it("links to the rule in the browser", () => {
  draw("memory");
  expect(document.querySelector("a")?.href).toBe(docs);
});

it("writes the rule's address out in the desktop app, with no link that would do nothing", () => {
  draw("tauri");
  expect(document.querySelector("a")).toBeNull();
  expect(document.body.textContent).toContain(`Docs: ${docs}`);
});
