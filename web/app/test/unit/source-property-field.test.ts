// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { PropertyField } from "../../src/components/PropertyField.tsx";

afterEach(() => render(null, document.body));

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
  await act(() => required(document.querySelector("button"), "apply button").click());
  expect(commitSource).toHaveBeenCalledWith(updated);
  expect(commit).not.toHaveBeenCalled();
});

it("resets a source draft locally and removes an optional source property when cleared", async () => {
  const commitSource = vi.fn();
  const source = '{"choose": {"params": {"count": !!int "20"}}}';
  render(h(PropertyField, { label: "Widget property overrides", kind: "object", value: {}, source, commit: vi.fn(), commitSource }), document.body);
  const input = required(document.querySelector("textarea"), "source field");
  await act(() => { input.value = "broken draft"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  const reset = [...document.querySelectorAll("button")].find(button => button.textContent === "Reset Widget property overrides");
  expect(reset).toBeDefined();
  await act(() => required(reset, "reset button").click());
  expect(input.value).toBe(source);
  expect(commitSource).not.toHaveBeenCalled();
  await act(() => { input.value = ""; input.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(() => required(document.querySelector("button"), "apply button").click());
  expect(commitSource).toHaveBeenCalledWith("null");
});
