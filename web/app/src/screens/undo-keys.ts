// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { app } from "../store.ts";
import { canvasFocus } from "./editor.ts";
import { canRedo, canUndo, editsRunning, redo, undo, undoKey } from "./history.ts";

/**
 * undoKeys runs Mod+Z and its redo keys for the view. From the canvas,
 * focus goes back to the canvas, on the selection the step restores, once
 * it is drawn: the option that held it may be gone (an undone insert) or
 * name another region.
 */
export function undoKeys(e: KeyboardEvent): void {
  const what = undoKey(e);
  if (!what || !(editsRunning() || (what === "undo" ? canUndo.value : canRedo.value))) return;
  e.preventDefault();
  const active = document.activeElement;
  const fromCanvas = active instanceof Element && active.closest(".canvas__layer") !== null;
  void (what === "undo" ? undo() : redo()).then((outcome) => {
    if (!fromCanvas || (outcome !== "saved" && outcome !== "pending")) return;
    const sel = app.selection.value;
    if (sel.widget !== undefined) canvasFocus.value = sel.region !== undefined ? { widget: sel.widget, path: sel.region } : { widget: sel.widget };
    else if (sel.screen !== undefined) canvasFocus.value = sel.region !== undefined ? { screen: sel.screen, path: sel.region } : { screen: sel.screen };
  });
}

/** undoKeysOnBody hears the undo keys when nothing has focus (the focused control went away): they still undo. */
export function undoKeysOnBody(e: KeyboardEvent): void {
  if (e.target === document.body || e.target === document.documentElement) undoKeys(e);
}

