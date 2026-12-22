// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { ParameterFields } from "../../src/components/ParameterFields.tsx";
import { app } from "../../src/store.ts";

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

/** leave moves focus out of the parameter the field is in, which saves it. */
async function leave(label: string): Promise<void> {
  await act(async () => { input(label).dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body })); await Promise.resolve(); });
}
const problem = () => document.querySelector('[role="alert"]')?.textContent ?? "";

it("saves the exact scalar when a parameter is left, once core has taken it", async () => {
  const preview = vi.fn(async () => undefined);
  const commit = vi.fn();
  render(h(ParameterFields, { to: "plans.home", params: { count: "20" }, sources: { count: '!!int "20"' }, preview, commit }), document.body);
  expect(input("Parameter 1 value").value).toBe("20");
  await change("Parameter 1 value", "9007199254740993");
  expect(preview).not.toHaveBeenCalled();
  await leave("Parameter 1 value");
  expect(preview).toHaveBeenCalledWith('"count":\n  9007199254740993');
  expect(commit).toHaveBeenCalledWith('"count":\n  9007199254740993');
});

it("saves nothing while focus stays in the parameter, or when nothing changed", async () => {
  const commit = vi.fn();
  render(h(ParameterFields, { to: "plans.home", params: { count: "20" }, preview: async () => undefined, commit }), document.body);
  await leave("Parameter 1 value");
  await change("Parameter 1 name", "total");
  await act(async () => { input("Parameter 1 name").dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: input("Parameter 1 value") })); await Promise.resolve(); });
  expect(commit).not.toHaveBeenCalled();
  await act(async () => { input("Parameter 1 value").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); await Promise.resolve(); });
  expect(commit).toHaveBeenCalledTimes(1);
});

it("adds and removes rows, and keeps a refused draft with the reason in plain words", async () => {
  const preview = vi.fn(async () => { throw new Error("schema-invalid at screens.plans.home.layout[0].params.count: screens.plans.home.layout[0].params.count must be a single value"); });
  const commit = vi.fn();
  render(h(ParameterFields, { to: "plans.home", params: {}, preview, commit }), document.body);
  await act(() => button("Add parameter").click());
  expect(document.activeElement).toBe(input("Parameter 1 name"));
  await change("Parameter 1 name", "Bad");
  await change("Parameter 1 value", "null");
  await leave("Parameter 1 value");
  expect(preview).not.toHaveBeenCalled();
  expect(problem()).toContain("lowercase");
  await change("Parameter 1 name", "count");
  await leave("Parameter 1 name");
  expect(problem()).toBe("Not saved. count must be a single value");
  expect(input("Parameter 1 name").value).toBe("count");
  expect(commit).not.toHaveBeenCalled();
  await act(() => button("Discard changes to parameters").click());
  expect(document.querySelectorAll('input[aria-label$=" name"]')).toHaveLength(0);
});

it("removes a parameter at once, and the property with the last one", async () => {
  const commit = vi.fn();
  render(h(ParameterFields, { to: "plans.home", params: { count: "20" }, preview: async () => undefined, commit }), document.body);
  await act(async () => { button("Remove parameter 1").click(); await Promise.resolve(); });
  expect(commit).toHaveBeenCalledWith("null");
});

it("drops a check that newer typing or newer files overtook", async () => {
  let finish: (() => void) | undefined;
  const preview = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  const commit = vi.fn();
  const props = { to: "plans.home", params: { count: "20" }, preview, commit, version: {} };
  render(h(ParameterFields, props), document.body);
  await change("Parameter 1 value", "21");
  await leave("Parameter 1 value");
  await change("Parameter 1 value", "22");
  await act(async () => { finish?.(); await Promise.resolve(); });
  await leave("Parameter 1 value");
  await act(() => render(h(ParameterFields, { ...props, version: {} }), document.body));
  await act(async () => { finish?.(); await Promise.resolve(); });
  expect(commit).not.toHaveBeenCalled();
  expect(input("Parameter 1 value").value).toBe("22");
});

it("requires a link before offering writable parameter controls", () => {
  render(h(ParameterFields, { to: "", params: {}, preview: vi.fn(), commit: vi.fn() }), document.body);
  expect(document.body.textContent).toContain("Navigates to");
  expect(button("Add parameter").disabled).toBe(true);
});

it("saves what a reader leaves for another region, and says so when it cannot", async () => {
  let finish: (() => void) | undefined;
  const preview = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  const commit = vi.fn();
  const files = app.files.value;
  const draw = () => render(h(ParameterFields, { to: "plans.home", params: { count: "20" }, preview, commit, version: files }), document.body);
  const go = async (value: string) => {
    draw();
    await change("Parameter 1 value", value);
    await leave("Parameter 1 value");
    render(null, document.body);
  };
  app.notice.value = null;
  await go("21");
  await act(async () => { finish?.(); await Promise.resolve(); });
  expect(commit).toHaveBeenCalledWith('"count":\n  21');
  expect(app.notice.value).toBeNull();

  await go("22");
  app.files.value = { ...files };
  await act(async () => { finish?.(); await Promise.resolve(); });
  expect(commit).toHaveBeenCalledTimes(1);
  expect(app.notice.value).toContain("Link parameters: not saved. The project changed");

  draw();
  await change("Parameter 1 name", "Bad");
  await leave("Parameter 1 name");
  render(null, document.body);
  expect(app.notice.value).toContain("lowercase");
  app.files.value = files;
  app.notice.value = null;
});
