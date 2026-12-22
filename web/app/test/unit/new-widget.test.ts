// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ dryEdit: vi.fn(), previewWidget: vi.fn(), edit: vi.fn(), navigate: vi.fn() }));
vi.mock("../../src/core.ts", () => ({ dryEdit: calls.dryEdit, getCore: () => ({ previewWidget: calls.previewWidget }) }));
vi.mock("../../src/screens/history.ts", () => ({ edit: calls.edit }));
vi.mock("../../src/state/theme.ts", async () => {
  const { signal } = await import("@preact/signals");
  return { wireframeTheme: { theme: signal({ modes: { appearance: "dark", density: "compact" } }) } };
});
vi.mock("../../src/screens/editor.ts", async () => {
  const { signal } = await import("@preact/signals");
  return { openWidgetDefinition: calls.navigate, saveStatus: signal(null), words: (value: string) => value };
});
vi.mock("../../src/store.ts", async () => {
  const { signal } = await import("@preact/signals");
  return { app: { host: signal({ name: "original" }), model: signal({ kinds: ["row", "text"] }), reads: signal(0), files: signal({ "screens.yaml": "original" }), selection: signal({ screen: "plans.home" }) } };
});
import { NewWidget } from "../../src/components/NewWidget.tsx";
import { app } from "../../src/store.ts";

function button(name: string): HTMLButtonElement {
  const result = [...document.querySelectorAll("button")].find(element => element.textContent === name);
  if (!result) throw new Error(`Missing ${name} button`);
  return result;
}
async function fill(name: string, value: string): Promise<void> {
  const label = [...document.querySelectorAll("label")].find(element => element.querySelector("span")?.textContent === name);
  const field = label?.querySelector("input");
  if (!field) throw new Error(`Missing ${name} field`);
  await act(() => { field.value = value; field.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function open(): Promise<void> {
  await act(() => render(h(NewWidget, {}), document.body));
  await act(() => button("New widget").click());
  await fill("ID", "new-row");
  await fill("Title", "Draft");
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  calls.dryEdit.mockResolvedValue({ files: { "screens.yaml": "proposed" } });
  calls.previewWidget.mockResolvedValue("<svg></svg>");
  calls.edit.mockResolvedValue("saved");
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value(this: HTMLDialogElement) { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); } });
});
afterEach(() => render(null, document.body));

it("discards a late preview after the draft changes and permits a fresh preview", async () => {
  const first = deferred<string>();
  calls.previewWidget.mockReturnValueOnce(first.promise);
  await open();
  await act(async () => { button("Preview").click(); await Promise.resolve(); });
  expect(button("Previewing…").disabled).toBe(true);
  await fill("Title", "Newer draft");
  await act(async () => { first.resolve("<svg>Old draft</svg>"); await first.promise; });
  expect(document.querySelector("dialog img")).toBeNull();
  expect(button("Preview").disabled).toBe(false);
  await act(async () => { button("Preview").click(); await Promise.resolve(); });
  expect(document.querySelector("dialog img")).not.toBeNull();
  expect(calls.edit).not.toHaveBeenCalled();
});

it("a project switch closes the old create dialog and a late save cannot navigate or leave new controls locked", async () => {
  const saved = deferred<string>();
  calls.edit.mockReturnValueOnce(saved.promise);
  await open();
  await act(async () => { button("Create widget").click(); await Promise.resolve(); });
  expect(button("Creating…").disabled).toBe(true);
  await act(() => { app.host.value = { name: "different" } as typeof app.host.value; app.reads.value++; });
  expect(document.querySelector("dialog")?.open).toBe(false);
  await act(async () => { saved.resolve("saved"); await saved.promise; });
  expect(calls.navigate).not.toHaveBeenCalled();
  await act(() => button("New widget").click());
  expect(button("Create widget").disabled).toBe(false);
});

it("cancel discards a pending preview without source writes or late preview content", async () => {
  const first = deferred<string>();
  calls.previewWidget.mockReturnValueOnce(first.promise);
  await open();
  await act(async () => { button("Preview").click(); await Promise.resolve(); });
  await act(() => button("Cancel").click());
  await act(async () => { first.resolve("<svg>Cancelled</svg>"); await first.promise; });
  expect(document.querySelector("dialog")?.open).toBe(false);
  expect(document.querySelector("dialog img")).toBeNull();
  expect(calls.edit).not.toHaveBeenCalled();
});

it("refuses blank fields and unavailable starter kinds before asking core to preview", async () => {
  await open();
  await fill("Title", "");
  await act(() => button("Create widget").click());
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("title");
  // A title with nothing an ID can be made from leaves the ID to be typed.
  await fill("Title", "植物");
  await fill("ID", "");
  await act(() => button("Preview").click());
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("widget ID");
  await fill("ID", "new-row");
  await fill("Title", "Draft");
  const original = app.model.peek();
  if (!original) throw new Error("Expected the open project model");
  await act(() => { app.model.value = { ...original, kinds: ["text"] }; });
  await act(() => button("Preview").click());
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("Enable them in starboard.yaml");
  expect(calls.dryEdit).not.toHaveBeenCalled();
  await act(() => { app.model.value = original; });
});

it("keeps a refused preview's original cause and draft, allowing correction without writes", async () => {
  calls.previewWidget.mockRejectedValueOnce(new Error("widget new-row already exists; choose another ID"));
  await open();
  await act(async () => { button("Preview").click(); await Promise.resolve(); });
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("widget new-row already exists; choose another ID");
  expect(button("Preview").disabled).toBe(false);
  expect(document.querySelector<HTMLInputElement>('input[aria-labelledby="new-widget-id-label"]')?.value).toBe("new-row");
  expect(calls.edit).not.toHaveBeenCalled();
});

it("refuses creation when source changes during validation and prevents Escape during an owned write", async () => {
  const proposed = deferred<{ files: Record<string, string> }>();
  calls.dryEdit.mockReturnValueOnce(proposed.promise);
  await open();
  await act(async () => { button("Create widget").click(); await Promise.resolve(); });
  const cancel = new Event("cancel", { cancelable: true });
  document.querySelector("dialog")?.dispatchEvent(cancel);
  expect(cancel.defaultPrevented).toBe(true);
  expect(button("Cancel").disabled).toBe(true);
  await act(() => { app.files.value = { "screens.yaml": "newer source" }; });
  await act(async () => { proposed.resolve({ files: { "screens.yaml": "old proposal" } }); await proposed.promise; });
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("source changed while validating");
  expect(calls.edit).not.toHaveBeenCalled();
  expect(button("Create widget").disabled).toBe(false);
});

it("previews with the selected appearance and density instead of dropping the existing environment context", async () => {
  await open();
  await act(async () => { button("Preview").click(); await Promise.resolve(); });
  expect(calls.previewWidget).toHaveBeenCalledWith(app.files.peek(), [expect.objectContaining({ op: "addWidget", widget: "new-row" })], "new-row", { modes: { appearance: "dark", density: "compact" } });
  expect(calls.dryEdit).not.toHaveBeenCalled();
  expect(calls.edit).not.toHaveBeenCalled();
});

it("keeps a draft open on same-project reload, invalidates its old preview and allows revalidation", async () => {
  const first = deferred<string>();
  calls.previewWidget.mockReturnValueOnce(first.promise);
  await open();
  await act(async () => { button("Preview").click(); await Promise.resolve(); });
  await act(() => { app.files.value = { "screens.yaml": "reloaded source" }; app.reads.value++; });
  expect(document.querySelector("dialog")?.open).toBe(true);
  expect(document.querySelector<HTMLInputElement>('input[aria-labelledby="new-widget-id-label"]')?.value).toBe("new-row");
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("source changed");
  await act(async () => { first.resolve("<svg>Old source</svg>"); await first.promise; });
  expect(document.querySelector("dialog img")).toBeNull();
  await act(async () => { button("Preview").click(); await Promise.resolve(); });
  expect(calls.previewWidget).toHaveBeenLastCalledWith(app.files.peek(), expect.any(Array), "new-row", expect.any(Object));
  expect(document.querySelector("dialog img")).not.toBeNull();
  expect(calls.edit).not.toHaveBeenCalled();
});
