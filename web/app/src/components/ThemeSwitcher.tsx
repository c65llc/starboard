// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The wireframe theme switcher: one select per axis of the linked design
// system's contract (appearance, density, ...) and a Neutral checkbox, the
// drawing core makes without a design. It is shown only for a project that
// links a design system, and changes the wireframes only, never the app's
// own light or dark chrome. Each change is announced: in the status line of
// the view it sits in (onSay) when that has one, so the view keeps one live
// region, and otherwise in its own.

import { useId, useState } from "preact/hooks";
import type { DesignInfo } from "@c65llc/starboard-core";

import { axesOf, wireframeTheme } from "../state/theme.ts";
import "../views/theme-switcher.css";

interface Props {
  design: DesignInfo | undefined;
  /** Says what a change came to in the view's own status line; without it, the switcher has its own. */
  onSay?: ((text: string) => void) | undefined;
}

export function ThemeSwitcher({ design, onSay }: Props) {
  // What the last change said, for this showing of the switcher only.
  const [own, setOwn] = useState("");
  const setSaid = onSay ?? setOwn;
  const id = useId();
  const view = wireframeTheme.view.value;
  if (!design?.ok || !view) return null;
  return (
    <fieldset class="theme-switcher">
      <legend class="theme-switcher__title">Wireframe theme</legend>
      {axesOf(design).map((a, i) => (
        <span key={a.name} class="theme-switcher__axis">
          <label for={`${id}-${i}`}>{a.name}</label>
          <select
            id={`${id}-${i}`}
            value={view.modes[a.name] ?? a.base}
            disabled={view.neutral}
            onChange={(e) => setSaid(wireframeTheme.setMode(design, a.name, e.currentTarget.value))}
          >
            {a.values.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </span>
      ))}
      <label class="theme-switcher__neutral">
        <input type="checkbox" checked={view.neutral} onChange={(e) => setSaid(wireframeTheme.setNeutral(design, e.currentTarget.checked))} />
        <span>Neutral</span>
      </label>
      {onSay ? null : (
        <p class="visually-hidden" role="status">
          {own}
        </p>
      )}
    </fieldset>
  );
}
