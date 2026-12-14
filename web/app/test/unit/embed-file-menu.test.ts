// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { signal } from "@preact/signals";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ commands: vi.fn(), run: vi.fn() }));
vi.mock("../../src/shell-adapter.ts", () => ({ starboardCommands: calls.commands }));
import { EmbedFileMenu } from "../../src/components/EmbedFileMenu.tsx";

function file(): HTMLButtonElement {
  const button = document.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]');
  if (!button) throw new Error("Missing File menu");
  return button;
}
afterEach(() => { render(null, document.body); vi.clearAllMocks(); });

it("opens with keyboard, invokes the existing command once and closes", async () => {
  calls.commands.mockReturnValue([{ id: "export-wireframe-svg", label: "Export Wireframe SVG…", run: calls.run, enabled: true }]);
  await act(() => render(h(EmbedFileMenu, {}), document.body));
  await act(() => { file().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
  const item = document.querySelector<HTMLButtonElement>('[role="menuitem"]');
  expect(item?.textContent).toBe("Export Wireframe SVG…");
  expect(document.activeElement).toBe(item);
  await act(() => item?.click());
  expect(calls.run).toHaveBeenCalledExactlyOnceWith();
  expect(file().getAttribute("aria-expanded")).toBe("false");
});

it("tracks disabled state and never invokes a disabled export", async () => {
  const enabled = signal(false);
  calls.commands.mockImplementation(() => [{ id: "export-wireframe-svg", label: "Export Wireframe SVG…", run: calls.run, enabled: enabled.value }]);
  await act(() => render(h(EmbedFileMenu, {}), document.body));
  await act(() => file().click());
  const item = () => document.querySelector<HTMLButtonElement>('[role="menuitem"]');
  expect(item()?.disabled).toBe(true);
  await act(() => item()?.click());
  expect(calls.run).not.toHaveBeenCalled();
  await act(() => { enabled.value = true; });
  expect(item()?.disabled).toBe(false);
});

it("Escape restores File focus and an outside click dismisses the menu", async () => {
  calls.commands.mockReturnValue([{ id: "export-wireframe-svg", label: "Export Wireframe SVG…", run: calls.run }]);
  await act(() => render(h(EmbedFileMenu, {}), document.body));
  await act(() => file().click());
  await act(() => { document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(document.querySelector('[role="menu"]')).toBeNull();
  expect(document.activeElement).toBe(file());
  await act(() => file().click());
  await act(() => { document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
  expect(document.querySelector('[role="menu"]')).toBeNull();
  expect(calls.run).not.toHaveBeenCalled();
});
