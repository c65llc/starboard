// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/pwa.ts", () => ({ updateAvailable: { value: false }, applyUpdate: () => undefined, dismissUpdate: () => undefined }));

import { isPassing, PASSING_MS, Toasts } from "../../src/components/Toasts.tsx";
import { app } from "../../src/store.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  render(null, document.body);
  app.notice.value = null;
  vi.useRealTimers();
});

const show = (notice: string) =>
  act(() => {
    app.notice.value = notice;
    render(h(Toasts, {}), document.body);
  });

describe("messages in the corner", () => {
  it("lets one that only says something was done go by itself", async () => {
    await show("Saved 2 files.");
    await act(() => void vi.advanceTimersByTime(PASSING_MS));
    expect(app.notice.value).toBeNull();
  });

  it("keeps it while the pointer is on it", async () => {
    await show("Saved 2 files.");
    await act(() => void document.querySelector(".toast")?.dispatchEvent(new Event("pointerenter")));
    await act(() => void vi.advanceTimersByTime(PASSING_MS * 2));
    expect(app.notice.value).toBe("Saved 2 files.");
  });

  it.each(["Not saved: the disk is full.", "Saved, not confirmed: no answer.", "Reloaded: changed on disk", "Source saved. Could not update generated outputs: no.", "Undone. Not saved: the disk is full."])("keeps %s until it is dismissed", async (notice) => {
    expect(isPassing(notice)).toBe(false);
    await show(notice);
    await act(() => void vi.advanceTimersByTime(PASSING_MS * 2));
    expect(app.notice.value).toBe(notice);
  });
});
