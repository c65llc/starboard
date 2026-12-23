// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen's subbar, under the window's toolbar: the screen picker, a tab per form factor (marked when it has its own
// layout), then, in a group of their own, Split and the Source tab, Override layout for a form factor drawn from
// the default layout, the wireframe theme switcher (for a project that links a
// design system), and the status line saying what the last change
// came to. Left and Right move between the tabs, as the APG tabs pattern
// has it.

import type { ComponentChildren, TargetedKeyboardEvent } from "preact";
import type { DesignInfo } from "@c65llc/starboard-core";

import { redoLabel, undoLabel } from "../screens/history.ts";
import { menuTitle } from "../undo-steps.ts";
import { Icon } from "./icons.tsx";
import { ThemeSwitcher } from "./ThemeSwitcher.tsx";

export interface TabSpec {
  id: string;
  label: string;
  /** "view" tabs (Split, Source) change what kind of view shows, not the device: they sit in their own group. */
  kind?: "device" | "view";
}

interface Props {
  tabs: TabSpec[];
  current: string;
  panel: string;
  onTab(id: string): void;
  /** Shown when the current form factor uses the default layout. */
  override?: { formFactor: string; disabled?: boolean; run(): void } | undefined;
  status: string | null;
  /** The project's linked design system: shows the wireframe theme switcher. */
  design?: DesignInfo | undefined;
  /** Puts text in the status line: the theme switcher says its changes there, in the toolbar's one live region. */
  onSay?: ((text: string) => void) | undefined;
  /** Undo and Redo, each disabled when there is nothing to do. */
  history?: { canUndo: boolean; canRedo: boolean; undo(): void; redo(): void } | undefined;
  /** The screen picker, first in the bar. */
  picker?: ComponentChildren;
  viewportControls?: ComponentChildren;
}

export const tabId = (id: string) => `screen-tab-${id}`;

export function Toolbar({ tabs, current, panel, onTab, override, status, history, design, onSay, picker, viewportControls }: Props) {
  const onKeyDown = (e: TargetedKeyboardEvent<HTMLButtonElement>, at: number) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const to = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (at + by + tabs.length) % tabs.length;
    if (by === 0 && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const next = tabs[to];
    if (!next) return;
    onTab(next.id);
    document.getElementById(tabId(next.id))?.focus();
  };
  return (
    <div class="subbar screen-toolbar">
      {picker}
      <div class="screen-toolbar__tabs" role="tablist" aria-label="View">
        {(["device", "view"] as const).map((kind) => {
          const group = tabs.map((t, at) => ({ t, at })).filter(({ t }) => (t.kind ?? "device") === kind);
          return group.length === 0 ? null : (
            <div key={kind} class="segmented segmented--small" role="none">
              {group.map(({ t, at }) => (
                <button
                  key={t.id}
                  id={tabId(t.id)}
                  type="button"
                  role="tab"
                  class="tab"
                  aria-selected={t.id === current ? "true" : "false"}
                  aria-controls={panel}
                  tabIndex={t.id === current ? 0 : -1}
                  onClick={() => onTab(t.id)}
                  onKeyDown={(e) => onKeyDown(e, at)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      {history ? (
        <div class="screen-toolbar__history">
          <button type="button" class="tb-btn" aria-label="Undo" title={menuTitle("undo", undoLabel.value)} disabled={!history.canUndo} onClick={history.undo}>
            <Icon name="undo" />
          </button>
          <button type="button" class="tb-btn" aria-label="Redo" title={menuTitle("redo", redoLabel.value)} disabled={!history.canRedo} onClick={history.redo}>
            <Icon name="redo" />
          </button>
        </div>
      ) : null}
      <ThemeSwitcher design={design} onSay={onSay} />
      {viewportControls}
      <p class="screen-toolbar__status" role="status">
        {status ?? ""}
      </p>
      {override ? (
        <button type="button" class="button button--small" disabled={override.disabled} onClick={override.run}>
          Override layout for {override.formFactor}
        </button>
      ) : null}
    </div>
  );
}
