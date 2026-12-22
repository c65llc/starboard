// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

// A second edit made while the first is still being saved starts from the
// first, so writing a whole list or map back undoes nothing.

import type { Model, Region, Screen } from "@c65llc/starboard-core";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, expect, it, vi } from "vitest";

import { RegionProperties } from "../../src/components/RegionProperties.tsx";
import { ScreenProperties } from "../../src/components/ScreenProperties.tsx";
import { StepBuilder } from "../../src/components/StepBuilder.tsx";
import { countDrafts, forgetDrafts } from "../../src/drafts.ts";
import { app } from "../../src/store.ts";

afterEach(() => {
  render(null, document.body);
  forgetDrafts();
  app.model.value = null;
  app.files.value = {};
});

const press = (label: string) => act(async () => {
  const found = [...document.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === label || button.textContent === label);
  if (!found) throw new Error(`no button ${label}`);
  found.click();
});
/** write types in the first field so labelled and leaves it. */
const write = (label: string, value: string) => act(async () => {
  const field = [...document.querySelectorAll("label")].find((each) => each.textContent?.startsWith(label))?.control as HTMLInputElement | null | undefined;
  if (!field) throw new Error(`no field ${label}`);
  field.focus();
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.blur();
});

it("keeps a renamed file when another is removed before the rename is saved", async () => {
  const ends: (() => void)[] = [];
  const set = vi.fn<(key: string, value: unknown) => Promise<void>>(() => new Promise<void>((resolve) => { ends.push(resolve); }));
  const screen = { id: "a", area: "a", platforms: ["ios", "web"], formFactors: ["phone"], status: {}, properties: { files: { ios: ["one.ts", "two.ts"], web: ["w.ts"] } } } as unknown as Screen;
  await act(() => render(h(ScreenProperties, { screen, set }), document.body));
  await write("File 1", "renamed.ts");
  await press("Remove two.ts");
  await press("Remove w.ts");
  expect(set.mock.calls).toEqual([
    ["files", { ios: ["renamed.ts", "two.ts"], web: ["w.ts"] }],
    ["files", { ios: ["renamed.ts"], web: ["w.ts"] }],
    ["files", { ios: ["renamed.ts"] }],
  ]);
  // Refused, all three: what the file holds is what shows.
  await act(async () => { ends.forEach((end) => end()); await Promise.resolve(); });
  expect(document.querySelector('[aria-label="Remove w.ts"]')).not.toBeNull();
});

it("keeps one platform's status when another's changes before it is saved", async () => {
  const set = vi.fn<(key: string, value: unknown) => Promise<void>>(() => new Promise(() => undefined));
  const shipped = { ios: "shipped", web: "shipped" };
  const screen = { id: "a", area: "a", platforms: ["ios", "web"], formFactors: ["phone"], status: shipped, properties: { status: shipped } } as unknown as Screen;
  await act(() => render(h(ScreenProperties, { screen, set }), document.body));
  for (const label of ["Status on ios", "Status on web"]) {
    await act(() => {
      const field = [...document.querySelectorAll("label")].find((each) => each.textContent?.startsWith(label))?.control as HTMLSelectElement;
      field.value = "proposed";
      field.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  expect(set).toHaveBeenLastCalledWith("status", { ios: "proposed", web: "proposed" });
});

it("keeps a renamed entry when the entries change before the rename is saved", async () => {
  const waits = () => new Promise<void>(() => undefined);
  const set = vi.fn(waits);
  const setSource = vi.fn<(key: string, source: string) => Promise<void>>(waits);
  const item = (label: string, at: number) => ({ label, to: "", requires: "", status: "", path: `layout[0].items[${at}]`, line: at + 2 });
  const region = { name: "tabs", kind: "tabs", label: "", to: "", requires: "", status: "", platformNote: "", width: "", style: {}, widget: "", inWidget: "", set: {}, children: [], item: null, empty: null, items: [item("Home", 0), item("Plants", 1)], path: "layout[0]", line: 1 } as unknown as Region;
  await act(() => render(h(RegionProperties, { region, screenIds: ["a"], isContainer: false, set, setSource }), document.body));
  await write("Entry label", "Today");
  await press("Move Plants up");
  await press("Add entry");
  await press("Remove Today");
  expect(set).toHaveBeenCalledWith("label", "Today", "layout[0].items[0]");
  const labels = setSource.mock.calls.map(([, source]) => [...source.matchAll(/label"?: "?(\w[\w ]*)/g)].map((found) => found[1]));
  expect(labels).toEqual([["Plants", "Today"], ["Plants", "Today", "Entry 3"], ["Plants", "Entry 3"]]);
});

it("forgets built steps once the flow has others, or text", async () => {
  const flow = { id: "f", file: "f.md", title: "F", entry: "a", steps: [] };
  const model = { screens: [{ id: "a", title: "A", layout: [], edges: [] }], flows: [flow] } as unknown as Model;
  app.model.value = model;
  app.files.value = { "f.md": "---\nid: f\n---\n\n## Steps\n" };
  await act(() => render(h(StepBuilder, { flow: flow as never, model, add: () => undefined }), document.body));
  await press("Add another step");
  expect(countDrafts()).toBe(1);
  app.files.value = { "f.md": "---\nid: f\n---\n\nIt starts at home.\n" };
  expect(countDrafts()).toBe(0);
  app.files.value = { "f.md": "---\nid: f\n---\n\n## Steps\n" };
  app.model.value = { ...model, flows: [{ ...flow, steps: [{ number: 1 }] }] } as unknown as Model;
  expect(countDrafts()).toBe(0);
});
