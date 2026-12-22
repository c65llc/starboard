// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Polite announcements in the corner: "Reloaded: changed on disk", a save
// the folder refused (with Save again), and the service worker's "Update
// available".

import { useEffect, useState } from "preact/hooks";

import { lastDeletedFlow, undo } from "../screens/history.ts";
import { saveStatus } from "../screens/editor.ts";
import { app } from "../store.ts";
import { applyUpdate, dismissUpdate, updateAvailable } from "../pwa.ts";
import { needsRetry } from "../state.ts";

/** How long a message that asks for nothing stays, in milliseconds. */
export const PASSING_MS = 8000;

/** undoFlow brings back the flow just deleted, and says so. */
async function undoFlow(): Promise<void> {
  await undo();
  app.notice.value = saveStatus.peek();
}

/** isPassing reports whether notice only says that something was done: it goes by itself, and all else waits for Dismiss. */
export const isPassing = (notice: string): boolean => /^(Saved|Fixed|Formatted|Generated) \d+ files?\.$|^Saved your .* first\.|^Nothing to change: |^(Undone|Redone)\b[^:]*$/.test(notice);

export function Toasts() {
  const notice = app.notice.value;
  // A reader with the pointer or focus on the message still wants it.
  const [isHeld, setHeld] = useState(false);
  useEffect(() => {
    if (notice === null || isHeld || !isPassing(notice)) return;
    const timer = setTimeout(() => {
      if (app.notice.peek() === notice) app.notice.value = null;
    }, PASSING_MS);
    return () => clearTimeout(timer);
  }, [notice, isHeld]);
  return (
    <div class="toasts" role="status" aria-live="polite">
      {notice ? (
        <div class="toast" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocusCapture={() => setHeld(true)} onBlurCapture={() => setHeld(false)}>
          <span class="toast__text">{notice}</span>
          {needsRetry(notice) ? (
            <button type="button" class="button button--small button--primary" onClick={() => void app.retrySave()}>
              Save again
            </button>
          ) : null}
          {notice.startsWith("Deleted the flow ") && lastDeletedFlow.value ? (
            <button type="button" class="button button--small button--primary" onClick={() => void undoFlow()}>
              Undo
            </button>
          ) : null}
          <button
            type="button"
            class="button button--small"
            onClick={() => {
              setHeld(false);
              app.notice.value = null;
            }}
          >
            Dismiss
          </button>
        </div>
      ) : null}
      {updateAvailable.value ? (
        <div class="toast">
          <span class="toast__text">Update available</span>
          <button type="button" class="button button--small button--primary" onClick={applyUpdate}>
            Reload
          </button>
          <button type="button" class="button button--small" onClick={dismissUpdate}>
            Later
          </button>
        </div>
      ) : null}
    </div>
  );
}
