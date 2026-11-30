// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The wireframe theme: how every wireframe in the app is drawn. A project
// that links a design system draws in its tokens, at the base value of each
// of the contract's axes until the viewer chooses others, or Neutral, which
// is the drawing core makes without a design. A project that links none
// draws as it always has. Neutral and no design both pass core no theme at
// all, so they are the very same drawing. This is the wireframe only: the
// app's own light or dark chrome follows the system and is not touched.
//
// The choice is the viewer's, kept in localStorage under the design's path,
// the folder it is linked at, relative to the project (so projects that link
// a design system at the same folder name share a choice, and one linked at
// another folder does not). A value the contract no longer has, or an axis
// it no longer names, falls back to its base; every storage access is
// guarded, since a browser may refuse it.

import { computed, signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { DesignAxis, DesignInfo, Theme } from "@c65llc/starboard-core";

import { canonicalTheme } from "../gallery/thumbs.ts";
import { MAX_THEME_AXES, MAX_THEME_NAME } from "../host/vscode-messages.ts";
import { app } from "../store.ts";

/** What the viewer chose: Neutral, or a value per axis (those the contract has and the choice names). */
export interface Choice {
  neutral: boolean;
  modes: Record<string, string>;
}

const BASE: Choice = { neutral: false, modes: {} };

/** storageKey is where the choice for the design at path is kept. */
export const storageKey = (path: string) => `starboard.wireframeTheme:${path}`;

/**
 * axesOf is the axes the switcher offers: those with values (a deferred axis
 * has none, or its `values` is missing), within the limits the VS Code
 * panel's validator holds a theme to, so every client sends the same theme.
 * An axis or value with too long a name is dropped, and no more than
 * MAX_THEME_AXES axes are offered.
 */
export const axesOf = (design: DesignInfo): DesignAxis[] =>
  design.axes
    .filter((a) => a.name.length >= 1 && a.name.length <= MAX_THEME_NAME && a.base.length <= MAX_THEME_NAME)
    .map((a) => ({ ...a, values: (a.values ?? []).filter((v) => v.length <= MAX_THEME_NAME) }))
    .filter((a) => a.values.length > 0)
    .slice(0, MAX_THEME_AXES);

/** The browser's storage, or null when it refuses it. */
function store(): Storage | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

/** load is the choice kept for path, or the base choice when there is none or it cannot be read. */
export function load(path: string, storage: Pick<Storage, "getItem"> | null = store()): Choice {
  try {
    const text = storage?.getItem(storageKey(path));
    const v: unknown = text ? JSON.parse(text) : null;
    if (typeof v !== "object" || v === null) return BASE;
    const { neutral, modes } = v as { neutral?: unknown; modes?: unknown };
    const own: Record<string, string> = {};
    if (typeof modes === "object" && modes !== null) {
      for (const [k, val] of Object.entries(modes)) if (typeof val === "string") own[k] = val;
    }
    return { neutral: neutral === true, modes: own };
  } catch {
    return BASE;
  }
}

function save(path: string, choice: Choice): void {
  try {
    store()?.setItem(storageKey(path), JSON.stringify(choice));
  } catch {
    // A browser that refuses storage keeps the choice for this visit only.
  }
}

/**
 * resolve is the theme to draw in: null for Neutral or no design (or one
 * whose contract could not be read); otherwise a value for every axis, the
 * choice's where the contract still has it and the axis's base where not.
 */
export function resolve(design: DesignInfo | undefined, choice: Choice): Theme | null {
  if (!design?.ok || choice.neutral) return null;
  const modes: Record<string, string> = {};
  for (const a of axesOf(design)) {
    const v = choice.modes[a.name];
    modes[a.name] = v !== undefined && a.values.includes(v) ? v : a.base;
  }
  return { modes };
}

/** said is what a change of theme is announced as. */
export function said(design: DesignInfo, theme: Theme | null): string {
  if (!theme) return "Wireframe theme: neutral";
  const values = axesOf(design).map((a) => theme.modes[a.name] ?? a.base);
  return `Wireframe theme: ${values.length > 0 ? values.join(", ") : "design system"}`;
}

/** createWireframeTheme is the theme state of the design signal shows. */
export function createWireframeTheme(design: ReadonlySignal<DesignInfo | undefined>) {
  // The choice made this visit, for the design at path; any other path reads storage.
  const chosen = signal<{ path: string; choice: Choice } | null>(null);
  const current = (d: DesignInfo): Choice => (chosen.value?.path === d.path ? chosen.value.choice : load(d.path));

  /** The canonical text of the theme: a string, so a change that draws the same is no change at all. */
  const key = computed(() => {
    const d = design.value;
    return canonicalTheme(d ? resolve(d, current(d)) : null);
  });
  /** The theme to pass core: null (nothing) for Neutral and for no design. */
  const theme = computed<Theme | null>(() => JSON.parse(key.value) as Theme | null);
  /** What the viewer has chosen, with every axis filled in; for the switcher's controls. */
  const view = computed(() => {
    const d = design.value;
    if (!d) return null;
    const choice = current(d);
    const modes = resolve(d, { neutral: false, modes: choice.modes })?.modes ?? {};
    return { neutral: choice.neutral, modes };
  });

  function change(d: DesignInfo, next: Choice): string {
    chosen.value = { path: d.path, choice: next };
    save(d.path, next);
    return said(d, resolve(d, next));
  }

  return {
    key,
    theme,
    view,
    /** setMode chooses value for axis, leaving Neutral as it is; it returns what to announce. */
    setMode(d: DesignInfo, axis: string, value: string): string {
      const c = current(d);
      const modes = { ...(resolve(d, { neutral: false, modes: c.modes })?.modes ?? {}), [axis]: value };
      return change(d, { neutral: c.neutral, modes });
    },
    /** setNeutral turns Neutral on or off, keeping the axes' choice behind it; it returns what to announce. */
    setNeutral(d: DesignInfo, neutral: boolean): string {
      return change(d, { neutral, modes: current(d).modes });
    },
  };
}

/** The app's wireframe theme, of the open project's design. */
export const wireframeTheme = createWireframeTheme(computed(() => app.model.value?.design));
