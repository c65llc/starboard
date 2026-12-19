// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Play's rules, apart from drawing: what a person can do on the screen
// showing (its regions' to and on), what each does to the stack of screens
// visited, and which transition token carries it. Pure, so it is tested
// without a page.

import type { Interaction, Motion, NavItem, Region, Screen, Transition } from "@c65llc/starboard-core";

/** One screen of the stack, in one of its states ("" is its first). */
export interface Frame {
  screen: string;
  state: string;
}

/**
 * Something a person can do on the screen showing: an on entry, or a
 * region's or nav item's to, which follows a tap. source is the path of the
 * region or item it is on, and region that region's path, whose box is where
 * to act on it.
 */
export interface PlayAction extends Omit<Interaction, "line"> {
  source: string;
  region: string;
  /** What the region or item is called, for a list of what can be done. */
  label: string;
}

/** shows reports whether r shows in state ("" is the first, which every region with no in shows in). */
function shows(r: Region, state: string, first: string): boolean {
  if (!r.in || r.in.length === 0) return true;
  return r.in.includes(state || first);
}

const labelOf = (r: Region): string => r.label || r.name || r.kind;

/**
 * actionsOf lists what can be done on s, drawn on formFactor in state, in
 * layout order: each region's or nav item's to first, as a tap that
 * navigates, then its on entries. A region the state hides, and everything
 * in it, offers nothing.
 */
export function actionsOf(s: Screen, formFactor: string, state: string): PlayAction[] {
  const out: PlayAction[] = [];
  const first = s.states[0] ?? "";
  const tree = s.layouts[formFactor] ?? s.layout;
  const linkOf = (to: string, transition: string | undefined): Omit<Interaction, "line"> =>
    transition ? { trigger: "tap", action: "navigate", to, transition } : { trigger: "tap", action: "navigate", to };
  const add = (owner: Region | NavItem, source: string, region: string, label: string) => {
    if (owner.to) out.push({ ...linkOf(owner.to, owner.transition), source, region, label });
    for (const entry of owner.on ?? []) {
      const rest: Omit<Interaction, "line"> & { line?: number } = { ...entry };
      delete rest.line;
      out.push({ ...rest, source, region, label });
    }
  };
  const walk = (regions: Region[]) => {
    for (const r of regions) {
      if (!shows(r, state, first)) continue;
      add(r, r.path, r.path, labelOf(r));
      for (const item of r.items) add(item, item.path, r.path, item.label || labelOf(r));
      walk(r.children);
      if (r.item) walk([r.item]);
    }
  };
  walk(tree);
  return out;
}

/** The outcome of an action: the stack after it, and what to say when it changes nothing a person can see. */
export interface Outcome {
  stack: Frame[];
  /** The frame the change animates from, or null when nothing moves. */
  from: Frame | null;
  /** Set when the action leaves the stack as it was, saying why. */
  note?: string;
}

/**
 * apply is what a does to stack, whose last frame is showing. navigate and
 * open push the screen they lead to, in their state; back and dismiss pop;
 * set-state changes the state showing. reveal, scroll-to and toggle change
 * nothing Play draws, so they leave the stack as it was and say what they
 * would do.
 */
export function apply(stack: Frame[], a: PlayAction, screens: ReadonlyMap<string, Screen>): Outcome {
  const top = stack[stack.length - 1];
  if (!top) return { stack, from: null, note: "Nothing is showing." };
  switch (a.action) {
    case "navigate":
    case "open": {
      const to = a.to ? screens.get(a.to) : undefined;
      if (!to) return { stack, from: null, note: `${a.to ?? "That screen"} is not a registered screen, so there is nowhere to go.` };
      const state = a.state && to.states.includes(a.state) ? a.state : "";
      return { stack: [...stack, { screen: to.id, state }], from: top };
    }
    case "back":
    case "dismiss":
      if (stack.length < 2) return { stack, from: null, note: `Nothing to go back to: this is where Play started.` };
      return { stack: stack.slice(0, -1), from: top };
    case "set-state": {
      const s = screens.get(top.screen);
      if (!s || !a.state || !s.states.includes(a.state)) return { stack, from: null, note: `${top.screen} has no state ${a.state ?? ""}.` };
      if ((top.state || s.states[0]) === a.state) return { stack, from: null, note: `Already in ${a.state}.` };
      return { stack: [...stack.slice(0, -1), { screen: top.screen, state: a.state }], from: top };
    }
    case "reveal":
      return { stack, from: null, note: `Reveals ${a.target ?? "a region"}.` };
    case "scroll-to":
      return { stack, from: null, note: `Scrolls to ${a.target ?? "a region"}.` };
    case "toggle":
      return { stack, from: null, note: `Toggles ${a.label}.` };
  }
  return { stack, from: null, note: `Play does not know the action ${a.action}.` };
}

/** tokenName is the name a transition: value names ("sheet-enter" for "@token:sheet-enter"), or "". */
export function tokenName(ref: string | undefined): string {
  const m = /^@token:([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(ref ?? "");
  return m?.[1] ?? "";
}

/**
 * transitionFor is the transition that carries a, moving from the screen
 * showing to the one after it: the action's own token, else the default
 * design.transitions sets for the presentation of the screen that comes in
 * (or, going back, the one that leaves), else none, which cuts. A token the
 * design system lacks is none too.
 */
export function transitionFor(a: PlayAction, presentation: string, motion: Motion | null): Transition | null {
  if (!motion) return null;
  const name = tokenName(a.transition) || motion.defaults[presentation] || "";
  return motion.transitions[name] ?? null;
}

/** The ways a change moves on screen. */
export type Movement = "push" | "pop" | "rise" | "fall" | "zoom-in" | "zoom-out" | "fade";

/**
 * movementOf is how a's change moves: a screen pushed slides in from the
 * end, a sheet rises, a dialog or window zooms in; going back reverses the
 * way the screen leaving came in; a state change fades.
 */
export function movementOf(action: string, presentation: string): Movement {
  // A state change stays on the same screen, so it fades whatever the screen's presentation.
  if (action === "set-state") return "fade";
  const back = action === "back" || action === "dismiss";
  switch (presentation) {
    case "sheet":
      return back ? "fall" : "rise";
    case "dialog":
    case "window":
      return back ? "zoom-out" : "zoom-in";
  }
  return back ? "pop" : "push";
}

/** keyframesOf is the Web Animations keyframes of a movement, for the screen coming in (or, going back, the one beneath). */
export function keyframesOf(m: Movement): Keyframe[] {
  switch (m) {
    case "push":
      return [{ transform: "translateX(100%)" }, { transform: "none" }];
    case "pop":
      return [{ transform: "translateX(-30%)", opacity: 0.6 }, { transform: "none", opacity: 1 }];
    case "rise":
      return [{ transform: "translateY(100%)" }, { transform: "none" }];
    case "fall":
      return [{ transform: "translateY(-10%)", opacity: 0.6 }, { transform: "none", opacity: 1 }];
    case "zoom-in":
      return [{ transform: "scale(0.9)", opacity: 0 }, { transform: "none", opacity: 1 }];
    case "zoom-out":
      return [{ transform: "scale(1.05)", opacity: 0.6 }, { transform: "none", opacity: 1 }];
    case "fade":
      return [{ opacity: 0 }, { opacity: 1 }];
  }
}

/** easingOf is t's timing function as CSS. */
export function easingOf(t: Transition): string {
  return `cubic-bezier(${t.easing.join(", ")})`;
}

/**
 * afterDelay is an after: trigger's delay in milliseconds: written out
 * ("after:500ms", "after:1.5s"), or a duration token of durations, the
 * design system's resolved for the motion setting showing ("after:breath").
 * It is null for any other trigger, and for a token durations lacks.
 */
export function afterDelay(trigger: string, durations: Readonly<Record<string, number>> = {}): number | null {
  const m = /^after:([0-9]+(?:\.[0-9]+)?)(ms|s)$/.exec(trigger);
  if (m) return Number(m[1]) * (m[2] === "s" ? 1000 : 1);
  const name = trigger.startsWith("after:") ? trigger.slice(6) : "";
  return name !== "" && Object.hasOwn(durations, name) ? (durations[name] ?? null) : null;
}

/** keyOf is the key a key: trigger names ("escape" for "key:escape", "cmd+k"), or "". */
export function keyOf(trigger: string): string {
  return trigger.startsWith("key:") ? trigger.slice(4) : "";
}

/** matchesKey reports whether e is the key combination key names, such as "escape", "enter" or "cmd+k". */
export function matchesKey(key: string, e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">): boolean {
  const parts = key.split("+");
  const main = parts.pop() ?? "";
  const mods = new Set(parts);
  const want = (m: string) => mods.has(m);
  if (want("cmd") !== e.metaKey || want("ctrl") !== e.ctrlKey || want("alt") !== e.altKey || want("shift") !== e.shiftKey) return false;
  const pressed = e.key.toLowerCase();
  const names: Record<string, string> = { esc: "escape", " ": "space", arrowleft: "left", arrowright: "right", arrowup: "up", arrowdown: "down" };
  return (names[pressed] ?? pressed) === main || pressed === main;
}

/** The part of an element a FrameMotion animates. */
export interface Animatable {
  animate(keyframes: Keyframe[], options: KeyframeAnimationOptions): { cancel(): void };
}

/**
 * FrameMotion plays one movement at a time on the reused frame element.
 * Starting a movement, or stopping, cancels the one still playing, so it
 * never carries over onto the next screen or past a switch to Reduce motion.
 */
export class FrameMotion {
  #playing: { cancel(): void } | null = null;

  /** play cancels any movement still playing and starts m on el. */
  play(el: Animatable, m: Movement, options: KeyframeAnimationOptions): void {
    this.stop();
    this.#playing = el.animate(keyframesOf(m), options);
  }

  /** stop cancels the movement still playing, if any. */
  stop(): void {
    this.#playing?.cancel();
    this.#playing = null;
  }
}

/** The transitions loaded for Play, with whether they were asked for in the reduced motion mode. */
export interface LoadedMotion {
  motion: Motion;
  reduced: boolean;
}

/**
 * motionInUse is the transitions Play animates with when Reduce motion is
 * reduce, given what has loaded. Transitions loaded for the other setting
 * are withheld, so Play cuts until the right ones arrive rather than play
 * full motion after Reduce motion is checked. Asked for less motion, a
 * design system with no reduced mode has nothing gentler to give: Play cuts.
 */
export function motionInUse(loaded: LoadedMotion | null, reduce: boolean): { motion: Motion | null; cut: boolean } {
  const motion = loaded && loaded.reduced === reduce ? loaded.motion : null;
  return { motion, cut: reduce && !motion?.hasReduced };
}
