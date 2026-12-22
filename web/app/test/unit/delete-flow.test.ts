// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { signal } from "@preact/signals";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Flow } from "@c65llc/starboard-core";

const calls = vi.hoisted(() => ({ edit: vi.fn(), gitSaved: vi.fn(), navigate: vi.fn() }));
vi.mock("../../src/git-saved.ts", () => ({ gitSaved: calls.gitSaved }));
vi.mock("../../src/screens/history.ts", () => ({ edit: calls.edit }));
vi.mock("../../src/screens/editor.ts", async () => {
  const { signal: make } = await import("@preact/signals");
  return { saveStatus: make(null), words: (value: string) => value };
});
vi.mock("../../src/router.ts", () => ({ navigate: calls.navigate }));
vi.mock("../../src/store.ts", async () => {
  const { signal: make } = await import("@preact/signals");
  return { app: { host: make({ name: "p" }), files: make({ "docs/flows/flows/plan.md": "text\n" }), notice: make(null) } };
});
import { DeleteFlow } from "../../src/components/DeleteFlow.tsx";
import type { FlowSession } from "../../src/flows/session.ts";
import { app } from "../../src/store.ts";

const flow = { id: "plan", title: "Plan a trip", file: "docs/flows/flows/plan.md" } as Flow;
const dirty = signal(false);
const save = vi.fn(() => {
  dirty.value = false;
  return Promise.resolve("saved");
});
const status = signal<string | null>(null);
const session = { dirty, save, status } as unknown as FlowSession;
const dialog = () => document.querySelector("dialog") as HTMLDialogElement;
const names = () => [...dialog().querySelectorAll("button")].map((b) => b.textContent);
const press = (name: string) =>
  act(async () => {
    [...document.querySelectorAll("button")].find((b) => b.textContent === name)?.click();
    await new Promise((done) => setTimeout(done, 0));
  });

beforeEach(async () => {
  vi.clearAllMocks();
  dirty.value = false;
  app.notice.value = null;
  app.host.value = { name: "p" } as typeof app.host.value;
  calls.edit.mockResolvedValue("saved");
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value(this: HTMLDialogElement) { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); } });
  await act(() => render(h(DeleteFlow, { flow, session }), document.body));
});
afterEach(() => render(null, document.body));

it("deletes a flow git has, says so, and shows the flows", async () => {
  calls.gitSaved.mockResolvedValue("saved");
  await press("Delete flow…");
  expect(dialog().textContent).toContain("Git has docs/flows/flows/plan.md as it is now");
  await press("Delete flow");
  expect(calls.edit).toHaveBeenCalledWith([{ op: "removeFlow", flow: "plan" }], { beforeRoute: { name: "flowEdit", flow: "plan" }, afterRoute: { name: "flows" } });
  expect(dialog().open).toBe(false);
  expect(app.notice.value).toBe("Deleted the flow plan.");
  expect(calls.navigate).toHaveBeenCalledWith({ name: "flows" });
});

it.each([
  ["untracked", "Git doesn't have docs/flows/flows/plan.md yet"],
  ["changed", "has changes git doesn't have yet"],
])("offers no deletion of one git cannot give back (%s) until it can", async (saved, words) => {
  calls.gitSaved.mockResolvedValue(saved);
  await press("Delete flow…");
  expect(dialog().textContent).toContain(words);
  expect(names()).toEqual(["Cancel", "Check again"]);
  calls.gitSaved.mockResolvedValue("saved");
  await press("Check again");
  expect(names()).toEqual(["Cancel", "Delete flow"]);
});

it("checks again on Delete, so a change made while the dialog was open is not lost", async () => {
  calls.gitSaved.mockResolvedValueOnce("saved").mockResolvedValueOnce("changed");
  await press("Delete flow…");
  await press("Delete flow");
  expect(calls.edit).not.toHaveBeenCalled();
  expect(names()).toEqual(["Cancel", "Check again"]);
});

it("asks the person to check where git cannot be seen, and leaves it to them", async () => {
  calls.gitSaved.mockResolvedValue("unknown");
  await press("Delete flow…");
  expect(dialog().textContent).toContain("Starboard can't tell from here whether git has");
  await press("Delete flow");
  expect(calls.edit).toHaveBeenCalledTimes(1);
});

it("saves what was typed before it asks git, and keeps the dialog open on a failed save", async () => {
  dirty.value = true;
  calls.gitSaved.mockResolvedValue("saved");
  calls.edit.mockResolvedValue("failed");
  await press("Delete flow…");
  expect(save).toHaveBeenCalledTimes(1);
  await press("Delete flow");
  expect(dialog().open).toBe(true);
  expect(dialog().querySelector('[role="alert"]')?.textContent).toBe("failed");
  expect(calls.navigate).not.toHaveBeenCalled();
});

it("offers no deletion while what was typed cannot be saved", async () => {
  dirty.value = true;
  status.value = "Not saved: the front matter is malformed.";
  save.mockResolvedValueOnce("failed");
  calls.gitSaved.mockResolvedValue("saved");
  await press("Delete flow…");
  expect(calls.gitSaved).not.toHaveBeenCalled();
  expect(dialog().textContent).toContain("What you typed in docs/flows/flows/plan.md is not saved");
  expect(dialog().querySelector('[role="alert"]')?.textContent).toBe("Not saved: the front matter is malformed.");
  expect(names()).toEqual(["Cancel", "Check again"]);
});

it.each([
  ["another project opens", () => { app.host.value = { name: "other" } as typeof app.host.value; }],
  ["the editor goes", () => render(null, document.body)],
])("deletes nothing when %s before git answers", async (_, happens) => {
  calls.gitSaved.mockResolvedValueOnce("saved");
  await press("Delete flow…");
  const { promise, resolve } = Promise.withResolvers<string>();
  calls.gitSaved.mockReturnValueOnce(promise);
  await press("Delete flow");
  await act(async () => {
    happens();
    resolve("saved");
    await new Promise((done) => setTimeout(done, 0));
  });
  expect(calls.edit).not.toHaveBeenCalled();
});
