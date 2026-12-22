// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { PropertyField } from "../../src/components/PropertyField.tsx";
import { app } from "../../src/store.ts";

afterEach(() => {
  render(null, document.body);
  app.files.value = {};
  app.notice.value = null;
});

function required<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${label}`);
  return value;
}

it("edits structured source without parsing large integers or converting scalar tags", async () => {
  const commit = vi.fn();
  const commitSource = vi.fn();
  const source = '[{"region": "choose", "params": {"count": !!int "9007199254740993", "enabled": !!bool "true", "literal": !!str "20"}}]';
  render(h(PropertyField, { label: "Child regions", kind: "array", value: [], source, commit, commitSource }), document.body);
  const input = required(document.querySelector("textarea"), "source field");
  expect(input.value).toBe(source);
  const updated = source.replace('"choose"', '"renamed"');
  await act(() => { input.value = updated; input.dispatchEvent(new Event("input", { bubbles: true })); });
  expect(commitSource).not.toHaveBeenCalled();
  await act(() => { input.dispatchEvent(new FocusEvent("blur")); });
  expect(commitSource).toHaveBeenCalledWith(updated);
  expect(commit).not.toHaveBeenCalled();
});

it("discards a source draft locally and removes an optional source property when cleared", async () => {
  const commitSource = vi.fn();
  const source = '{"choose": {"params": {"count": !!int "20"}}}';
  render(h(PropertyField, { label: "Widget property overrides", kind: "object", value: {}, source, commit: vi.fn(), commitSource }), document.body);
  const input = required(document.querySelector("textarea"), "source field");
  await act(() => { input.value = "broken draft"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  const reset = [...document.querySelectorAll("button")].find(button => button.textContent === "Discard change to Widget property overrides");
  expect(reset).toBeDefined();
  await act(() => required(reset, "reset button").click());
  expect(input.value).toBe(source);
  expect(commitSource).not.toHaveBeenCalled();
  await act(() => { input.value = ""; input.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(() => { input.dispatchEvent(new FocusEvent("blur")); });
  expect(commitSource).toHaveBeenCalledWith("null");
});

it("keeps source core refuses, saying why without the file's paths", async () => {
  const commitSource = vi.fn();
  const check = vi.fn(async () => { throw new Error("schema-invalid at screens.a.b.layout[0].on[0].to: screens.a.b.layout[0].on[0].to is required: navigate needs the screen it leads to"); });
  render(h(PropertyField, { label: "Interactions as code", kind: "array", value: [], source: "", check, commit: vi.fn(), commitSource }), document.body);
  const input = required(document.querySelector("textarea"), "source field");
  await act(() => { input.value = "[{trigger: tap, action: navigate}]"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(async () => { input.dispatchEvent(new FocusEvent("blur")); await Promise.resolve(); });
  expect(required(document.querySelector('[role="alert"]'), "problem").textContent).toBe("Not saved. to is required: navigate needs the screen it leads to");
  expect(input.value).toBe("[{trigger: tap, action: navigate}]");
  expect(commitSource).not.toHaveBeenCalled();
});

it.each([["stays open", false], ["is gone", true]])("saves nothing when the project changed while the text was checked, and the field %s", async (_, leaves) => {
  let passed!: () => void;
  const commitSource = vi.fn();
  render(h(PropertyField, { label: "Interactions as code", kind: "array", value: [], source: "", check: () => new Promise<void>((resolve) => { passed = resolve; }), commit: vi.fn(), commitSource }), document.body);
  const input = required(document.querySelector("textarea"), "source field");
  await act(() => { input.value = "[]"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(() => { input.dispatchEvent(new FocusEvent("blur")); });
  app.files.value = { "starboard.yaml": "version: 1" };
  if (leaves) render(null, document.body);
  await act(async () => { passed(); await Promise.resolve(); });
  expect(commitSource).not.toHaveBeenCalled();
  if (leaves) expect(app.notice.value).toContain("Interactions as code: not saved. The project changed");
  else expect(document.querySelector('[role="alert"]')?.textContent).toContain("Leave the field again to save it.");
});
