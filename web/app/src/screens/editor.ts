// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen editor's own state, beside the app's: which form factor and
// tab are showing, where screens.yaml is, and the last save's outcome in
// words. Every change still goes through app.applyEdit, applyChanges or
// applyFix; run reports what each outcome means for the user, and edit
// (src/screens/history.ts) runs ops through core and records them for undo.

import { effect, signal } from "@preact/signals";
import type { Screen } from "@c65llc/starboard-core";

import { getCore } from "../core.ts";
import { DEFAULT_CONTENT } from "../host/host.ts";
import { navigate, route } from "../router.ts";
import type { EditOutcome } from "../state.ts";
import { app } from "../store.ts";
import { plainProblem } from "./plain-problem.ts";
import type { Placeable } from "./library.ts";
import { placeTarget } from "./logic.ts";
import type { Target } from "./logic.ts";
import type { LayoutTarget } from "./target.ts";
import { sameTarget, targetSelection } from "./target.ts";

/** The form factor chosen for a screen; another screen starts on its first. */
export const chosen = signal<{ screen: string; formFactor: string } | null>(null);

/** Which of the view's tabs shows: the wireframe of a form factor, or the source. */
export const tab = signal<"layout" | "source">("layout");

/** A line of screens.yaml for the Source tab to show and put the cursor on, set by a lint finding. */
export const sourceLine = signal<number | null>(null);

/**
 * A request for the canvas of screen to take focus on its option for path
 * (on its roving stop when path is undefined, or not drawn), once drawn:
 * an undo or redo made from the canvas puts focus back on what it selects.
 */
export const canvasFocus = signal<(LayoutTarget & { path?: string }) | null>(null);

/** The last change's outcome, as the status line says it. */
export const saveStatus = signal<string | null>(null);

// A status intended for a document survives its next mount only.
let statusFor: LayoutTarget | undefined;
const widgetOrigin = signal<string | undefined>(undefined);

/** sayOnTarget preserves a status while navigating to its document. */
export function sayOnTarget(target: LayoutTarget, text: string): void {
  statusFor = target;
  saveStatus.value = text;
}

/** sayOn preserves the existing screen status contract. */
export function sayOn(screen: string, text: string): void {
  sayOnTarget({ screen }, text);
}

/** documentShown keeps only a status addressed to this document namespace. */
export function documentShown(target: LayoutTarget | undefined): void {
  const kept = target !== undefined && statusFor !== undefined && sameTarget(statusFor, target);
  statusFor = undefined;
  if (!kept) saveStatus.value = null;
}

/** screenShown clears stale status when a screen mounts. */
export function screenShown(screen: string | undefined): void {
  documentShown(screen === undefined ? undefined : { screen });
}

/** openWidgetDefinition remembers the originating screen for the explicit Back action. */
export function openWidgetDefinition(widget: string): void {
  const current = route.peek();
  if (current.name === "screens") widgetOrigin.value = current.screen ?? app.model.peek()?.screens[0]?.id;
  navigate({ name: "widgets", widget });
}

/** returnToScreens goes to the originating screen when it still exists. */
export function returnToScreens(): void {
  const screen = widgetReturnScreen();
  navigate(screen ? { name: "screens", screen } : { name: "screens" });
}

/** The project-relative path of screens.yaml, as core.scope finds the content root. */
export const registryPath = signal(`${DEFAULT_CONTENT}/screens.yaml`);

effect(() => {
  const files = app.files.value;
  if (!files["starboard.yaml"]) return;
  getCore()
    .scope(files)
    .then((s) => {
      registryPath.value = s.content === "." || s.content === "" ? "screens.yaml" : `${s.content}/screens.yaml`;
    })
    .catch(() => undefined); // starboard.yaml does not parse: lint says so, and the default stands
});

/** The state chosen for a screen's wireframe; another screen starts in its first. */
export const chosenState = signal<{ screen: string; state: string } | null>(null);

/** stateOf is the state s is drawn in: the one chosen for it while s still declares it, else "" (its first). */
export function stateOf(s: Screen): string {
  const c = chosenState.value;
  return c && c.screen === s.id && s.states.includes(c.state) ? c.state : "";
}

/** formFactorOf is the form factor showing for s. */
export function formFactorOf(s: Screen): string {
  const c = chosen.value;
  if (c && c.screen === s.id && s.formFactors.includes(c.formFactor)) return c.formFactor;
  return s.formFactors[0] ?? "";
}

/** words says what an edit's outcome means for the change. */
export function words(outcome: EditOutcome): string {
  switch (outcome) {
    case "saved":
      return "Saved · formatted";
    case "pending":
      return "Change kept for download";
    case "reloaded":
      return "Not saved: the file changed on disk, so it was reloaded. Make the change again.";
    case "failed":
      return "Not saved: the folder refused the write. Save again from the notice.";
    case "discarded":
      return "Not saved: the project was reloaded before the change was written.";
  }
}

/** say puts text in the status line, unless the change it is about is of a project no longer open: then only the "Saving…" it left goes. */
function say(current: () => boolean, text: string): void {
  if (current()) saveStatus.value = text;
  else if (saveStatus.value === "Saving…") saveStatus.value = null;
}

/**
 * run waits for a change and puts its outcome in the status line. A caller
 * whose change belongs to one project passes current, which says whether that
 * project is still the open one: once it is not, the outcome is no news about
 * what is on screen, and the status line is left alone.
 */
export async function run(change: Promise<EditOutcome>, current: () => boolean = () => true): Promise<EditOutcome> {
  saveStatus.value = "Saving…";
  try {
    const outcome = await change;
    say(current, words(outcome));
    return outcome;
  } catch (err) {
    say(current, `Not saved: ${plainProblem(err instanceof Error ? err.message : String(err))}`);
    return "failed";
  }
}

/** selectRegion selects the region at path of screen, or only the screen when path is undefined. */
export function selectRegion(screen: string, path?: string): void {
  app.selection.value = path === undefined ? { screen } : { screen, region: path };
}

/** The inspector's field to go to, by its label, for the finding just chosen; the inspector clears it once there. */
export const wantedField = signal<{ label: string } | null>(null);

/**
 * goTo shows what a lint finding is about: its screen, on the form factor
 * whose layout holds its region, with the region selected (or only the
 * screen, when no form factor draws that layout: placeTarget); or its flow.
 */
export function goTo(target: Target): void {
  if (target.kind === "none") return;
  wantedField.value = "field" in target && target.field !== undefined ? { label: target.field } : null;
  if (target.kind === "flow") {
    navigate({ name: "flowEdit", flow: target.flow });
    return;
  }
  if (target.kind === "widget") {
    openWidgetDefinition(target.widget);
    app.selection.value = targetSelection({ widget: target.widget }, target.region);
    return;
  }
  if (target.kind === "source") {
    if (route.value.name !== "screens") navigate({ name: "screens" });
    tab.value = "source";
    sourceLine.value = target.line ?? null;
    return;
  }
  const s = app.model.value?.screens.find((x) => x.id === target.screen);
  let region = target.region;
  if (s) {
    const place = placeTarget(s, formFactorOf(s), target);
    chosen.value = { screen: s.id, formFactor: place.formFactor };
    region = place.region;
  }
  tab.value = "layout";
  selectRegion(target.screen, region);
  navigate({ name: "screens", screen: target.screen });
}

/** What the canvas showing offers the library (components/Library.tsx), which is drawn in another part of the window. */
export interface CanvasPort {
  /** add puts what place places where "+ Region" would; false when the canvas cannot add now (a label edit, a move). */
  add(place: Placeable): boolean;
  /** drag hands a press on a library item to the canvas, which says where it may land and adds it there. */
  drag(place: Placeable, e: PointerEvent): void;
}

/** The canvas showing, or null when none is (the Source tab, a screen on no platform). */
export const canvasPort = signal<CanvasPort | null>(null);

/** The screen picker's popover is open (Mod+P, or its button in the subbar). */
export const pickerOpen = signal(false);

/** The New screen dialog is asked for: by the picker, the project menu or a button; the dialog clears it as it opens. */
export const newScreenOpen = signal(false);

/** widgetReturnScreen resolves a valid return destination for definition lifecycle history. */
export function widgetReturnScreen(): string | undefined {
  const screens = app.model.peek()?.screens ?? [];
  return screens.find(screen => screen.id === widgetOrigin.peek())?.id ?? screens[0]?.id;
}
