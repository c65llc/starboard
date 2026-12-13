// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { ParameterFields } from "../../src/components/ParameterFields.tsx";

afterEach(() => render(null, document.body));
function button(label: string): HTMLButtonElement {
  const element = [...document.querySelectorAll("button")].find(value => value.textContent === label);
  if (!element) throw new Error(`Missing ${label} button`);
  return element;
}
function input(label: string): HTMLInputElement {
  const element = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!element) throw new Error(`Missing ${label} input`);
  return element;
}
async function change(label: string, value: string): Promise<void> {
  await act(() => { const field = input(label); field.value = value; field.dispatchEvent(new Event("input", { bubbles: true })); });
}

it("previews without saving, then saves exact scalar drafts and resets locally", async () => {
  const preview = vi.fn(async () => undefined);
  const commit = vi.fn();
  render(h(ParameterFields, { to: "plans.home", params: { count: "20" }, sources: { count: '!!int "20"' }, preview, commit }), document.body);
  expect(input("Parameter 1 value").value).toBe("20");
  await change("Parameter 1 value", "9007199254740993");
  expect(button("Save parameters").disabled).toBe(true);
  await act(async () => { button("Preview parameters").click(); await Promise.resolve(); });
  expect(preview).toHaveBeenCalledWith('"count":\n  9007199254740993');
  expect(commit).not.toHaveBeenCalled();
  expect(button("Save parameters").disabled).toBe(false);
  await act(() => button("Save parameters").click());
  expect(commit).toHaveBeenCalledWith('"count":\n  9007199254740993');
  await change("Parameter 1 value", '"20"');
  await act(() => button("Reset parameters").click());
  expect(input("Parameter 1 value").value).toBe("20");
  expect(commit).toHaveBeenCalledTimes(1);
});

it("adds and removes rows, refuses invalid names before preview and keeps core refusals without saves", async () => {
  const preview = vi.fn(async () => { throw new Error("params.count must be a single value; fix it and preview again"); });
  const commit = vi.fn();
  render(h(ParameterFields, { to: "plans.home", params: {}, preview, commit }), document.body);
  await act(() => button("Add parameter").click());
  expect(document.activeElement).toBe(input("Parameter 1 name"));
  await change("Parameter 1 name", "Bad");
  await change("Parameter 1 value", "null");
  await act(async () => { button("Preview parameters").click(); await Promise.resolve(); });
  expect(preview).not.toHaveBeenCalled();
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("lowercase");
  await change("Parameter 1 name", "count");
  await act(async () => { button("Preview parameters").click(); await Promise.resolve(); });
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("must be a single value");
  expect(button("Save parameters").disabled).toBe(true);
  expect(commit).not.toHaveBeenCalled();
  await act(() => button("Remove parameter 1").click());
  expect(document.querySelectorAll('input[aria-label$=" name"]')).toHaveLength(0);
});

it("discards a late preview after input, reset or a newer source snapshot", async () => {
  let finish: (() => void) | undefined;
  const preview = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  const commit = vi.fn();
  const props = { to: "plans.home", params: { count: "20" }, preview, commit, version: {} };
  render(h(ParameterFields, props), document.body);
  await change("Parameter 1 value", "21");
  await act(async () => { button("Preview parameters").click(); await Promise.resolve(); });
  await change("Parameter 1 value", "22");
  await act(async () => { finish?.(); await Promise.resolve(); });
  expect(button("Save parameters").disabled).toBe(true);
  await act(async () => { button("Preview parameters").click(); await Promise.resolve(); });
  await act(() => render(h(ParameterFields, { ...props, version: {} }), document.body));
  await act(async () => { finish?.(); await Promise.resolve(); });
  expect(button("Save parameters").disabled).toBe(true);
  expect(commit).not.toHaveBeenCalled();
});

it("requires a link before offering writable parameter controls", () => {
  render(h(ParameterFields, { to: "", params: {}, preview: vi.fn(), commit: vi.fn() }), document.body);
  expect(document.body.textContent).toContain("Navigates to");
  expect(button("Add parameter").disabled).toBe(true);
  expect(button("Save parameters").disabled).toBe(true);
});
