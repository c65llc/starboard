// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ dryEdit: vi.fn(), edit: vi.fn(), returnToScreens: vi.fn() }));
vi.mock("../../src/core.ts", () => ({ dryEdit: calls.dryEdit }));
vi.mock("../../src/screens/history.ts", () => ({ edit: calls.edit }));
vi.mock("../../src/screens/editor.ts", async () => {
  const { signal } = await import("@preact/signals");
  return { returnToScreens: calls.returnToScreens, widgetReturnScreen: () => "outline.editor", saveStatus: signal(null), words: (value: string) => value };
});
vi.mock("../../src/router.ts", async () => {
  const { signal } = await import("@preact/signals");
  return { route: signal({ name: "widgets", widget: "note-row" }) };
});
vi.mock("../../src/store.ts", async () => {
  const { signal } = await import("@preact/signals");
  return { app: { host: signal({ name: "original" }), reads: signal(0), files: signal({ "screens.yaml": "original" }), selection: signal({ widget: "note-row" }), model: signal({
    screens: [{ id: "outline.editor", title: "Outline", area: "outline", purpose: "", presentation: "root", status: {}, platforms: [], formFactors: [], layout: [], layouts: {}, edges: [], files: {}, line: 1 }],
    widgets: [{ id: "note-row", title: "Note", purpose: "", tokens: "", base: "", layout: [], line: 1 }],
    flows: [], areas: ["outline"], idPattern: "", refPattern: "", flowIdPattern: "", flowKeys: [], kinds: [], presentations: [], styleRoles: [], kindInfo: [],
  }) } };
});
import { RemoveWidget } from "../../src/components/RemoveWidget.tsx";
import { app } from "../../src/store.ts";
import { route } from "../../src/router.ts";

function button(root: ParentNode, name: string): HTMLButtonElement {
  const found = [...root.querySelectorAll("button")].find(element => element.textContent === name);
  if (!found) throw new Error(`Missing ${name} button`);
  return found;
}
const dialog = () => document.querySelector("dialog") as HTMLDialogElement;
async function open() {
  await act(() => render(h(RemoveWidget, { id: "note-row" }), document.body));
  await act(() => button(document, "Remove definition").click());
}
async function confirm() { await act(async () => { button(dialog(), "Remove definition").click(); await Promise.resolve(); }); }
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
beforeEach(() => {
  vi.clearAllMocks();
  calls.dryEdit.mockResolvedValue({ files: { "screens.yaml": "removed" } });
  calls.edit.mockResolvedValue("saved");
  route.value = { name: "widgets", widget: "note-row" };
  app.files.value = { "screens.yaml": "original" };
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value(this: HTMLDialogElement) { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); } });
});
afterEach(() => render(null, document.body));

it("Cancel preserves source, writes nothing and restores opener focus", async () => {
  await open();
  await act(() => button(dialog(), "Cancel").click());
  expect(dialog().open).toBe(false);
  expect(document.activeElement).toBe(button(document, "Remove definition"));
  expect(calls.dryEdit).not.toHaveBeenCalled();
  expect(calls.edit).not.toHaveBeenCalled();
  expect(app.files.peek()).toEqual({ "screens.yaml": "original" });
});
it("refuses a source change during preflight and prevents Escape during an owned removal", async () => {
  const pending = deferred<{ files: Record<string, string> }>();
  calls.dryEdit.mockReturnValueOnce(pending.promise);
  await open(); await confirm();
  const cancel = new Event("cancel", { cancelable: true });
  dialog().dispatchEvent(cancel);
  expect(cancel.defaultPrevented).toBe(true);
  expect(button(dialog(), "Cancel").disabled).toBe(true);
  await act(() => { app.files.value = { "screens.yaml": "newer source" }; });
  await act(async () => { pending.resolve({ files: { "screens.yaml": "old proposal" } }); await pending.promise; });
  expect(dialog().querySelector('[role="alert"]')?.textContent).toContain("source changed while validating removal");
  expect(calls.edit).not.toHaveBeenCalled();
  expect(button(dialog(), "Cancel").disabled).toBe(false);
  expect(app.files.peek()).toEqual({ "screens.yaml": "newer source" });
});
it("a project switch discards old validation without unlocking a newer removal", async () => {
  const first = deferred<{ files: Record<string, string> }>();
  const second = deferred<{ files: Record<string, string> }>();
  calls.dryEdit.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  await open(); await confirm();
  await act(() => { app.host.value = { name: "new" } as typeof app.host.value; app.reads.value++; });
  expect(dialog().open).toBe(false);
  await act(() => button(document, "Remove definition").click());
  await confirm();
  await act(async () => { first.resolve({ files: {} }); await first.promise; });
  expect(button(dialog(), "Removing…").disabled).toBe(true);
  expect(calls.edit).not.toHaveBeenCalled();
  await act(async () => { second.resolve({ files: {} }); await second.promise; });
  expect(calls.edit).toHaveBeenCalledTimes(1);
  expect(calls.returnToScreens).toHaveBeenCalledTimes(1);
});
it("keeps the original refusal cause and permits a corrected retry", async () => {
  calls.dryEdit.mockRejectedValueOnce(new Error("note-row is now used by phone; remove that instance"));
  await open(); await confirm();
  expect(dialog().querySelector('[role="alert"]')?.textContent).toContain("note-row is now used by phone; remove that instance");
  expect(button(dialog(), "Remove definition").disabled).toBe(false);
  expect(calls.edit).not.toHaveBeenCalled();
  await confirm();
  expect(calls.edit).toHaveBeenCalledTimes(1);
});
it("a late save cannot navigate away from a newer widget view", async () => {
  const pending = deferred<string>();
  calls.edit.mockReturnValueOnce(pending.promise);
  await open(); await confirm();
  await act(() => { route.value = { name: "widgets", widget: "other" }; });
  await act(async () => { pending.resolve("saved"); await pending.promise; });
  expect(calls.returnToScreens).not.toHaveBeenCalled();
  expect(route.peek()).toEqual({ name: "widgets", widget: "other" });
});
