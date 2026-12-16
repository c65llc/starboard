// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { afterEach, expect, it, vi } from "vitest";
import { exerciseSvgExportMenu } from "../../src/svg-export-menu-test.ts";

afterEach(() => { document.body.replaceChildren(); vi.unstubAllGlobals(); });
function setup(previous = false) {
  const file = document.createElement("button"); file.textContent = "File";
  const toasts = document.createElement("div"); toasts.className = "toasts";
  const show = () => {
    toasts.innerHTML = '<div class="toast"><span class="toast__text">Saved screen.svg.</span><button>Dismiss</button></div>';
    toasts.querySelector("button")?.addEventListener("click", () => toasts.replaceChildren());
  };
  if (previous) show();
  file.addEventListener("click", () => queueMicrotask(() => {
    const item = document.createElement("button"); item.role = "menuitem"; item.textContent = "Export Wireframe SVG…";
    item.addEventListener("click", () => queueMicrotask(show)); document.body.append(item);
  }));
  document.body.append(file, toasts);
}
it("waits for menu DOM readiness when an occluded webview does not paint", async () => {
  setup(); vi.stubGlobal("requestAnimationFrame", vi.fn(() => 0));
  const timeout = new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error("The probe depended on a stopped paint clock")), 100));
  await expect(Promise.race([exerciseSvgExportMenu(), timeout])).resolves.toBe("Saved screen.svg.");
});
it("observes a fresh completion even when the previous export used the same filename", async () => {
  setup(true); vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { queueMicrotask(() => callback(0)); return 0; });
  const timeout = new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error("The old notice hid the new completion")), 100));
  await expect(Promise.race([exerciseSvgExportMenu(), timeout])).resolves.toBe("Saved screen.svg.");
});
