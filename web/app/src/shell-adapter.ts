// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Starboard's ShellHost (shell-host.ts): what the shared shell
// (components/AppShell.tsx, views/Open.tsx, shell.ts) knows of Starboard.
// This file is Starboard's own; the shell files are the same in Gantry and
// Airframe, whose adapters say the same things of them.

import { h } from "preact";

import { ReadonlyHost } from "./host/readonly.ts";
import { navigate, route } from "./router.ts";
import type { Route } from "./router.ts";
import { newScreenOpen } from "./screens/editor.ts";
import type { ShellHost, ShellMenuEntry } from "./shell-host.ts";
import { app, cliSetup, nativeOpener, nativeRecentsChanged, openNativeFolder, openNativeRecent } from "./store.ts";

/** subtitleFor is what the toolbar says under the project's name: the selection, or the view. */
export function subtitleFor(r: Route, readonly: boolean): string {
  const model = app.model.value;
  let what = shellHost.views.find((v) => v.match.includes(r.name))?.label ?? "";
  if (r.name === "screens") {
    const s = r.screen ? model?.screens.find((x) => x.id === r.screen) : model?.screens[0];
    if (s) what = s.title && s.title !== s.id ? `${s.title} · ${s.id}` : s.id;
  } else if (r.name === "widgets") {
    const widget = model?.widgets.find(w => w.id === r.widget);
    what = `Widget · ${widget?.title || r.widget}`;
  } else if (r.name === "flowEdit" || r.name === "flowWalk") {
    const f = model?.flows.find((x) => x.id === r.flow);
    if (f) what = f.title || f.id;
  }
  return readonly ? (what ? `View only · ${what}` : "View only") : what;
}

export const shellHost: ShellHost = {
  name: "Starboard",
  tagline: "Screens and flows, as plain files.",
  docs: "https://starboard.uijig.com",
  source: "https://github.com/c65llc/starboard",
  iconUrl: `${import.meta.env.BASE_URL}icons/icon-192.png`,
  projectFile: "starboard.yaml",

  views: [
    { label: "Gallery", to: { name: "gallery" }, match: ["gallery"] },
    { label: "Screens", to: { name: "screens" }, match: ["screens", "widgets"] },
    { label: "Flows", to: { name: "flows" }, match: ["flows", "flowEdit", "flowWalk"] },
    { label: "App map", to: { name: "map" }, match: ["map"] },
  ],
  subtitle: subtitleFor,
  // The lint panel is under Screens, which is not the problems indicator's own view.
  problems: { to: { name: "screens" }, isView: false },
  menuFirst: (): ShellMenuEntry[] =>
    // New Screen… opens the screen editor's dialog; not while screens.yaml cannot be read into a model.
    app.model.value !== null
      ? [
          {
            label: "New Screen…",
            run: () => {
              if (route.value.name !== "screens") navigate({ name: "screens" });
              newScreenOpen.value = true;
            },
          },
          "separator",
        ]
      : [],
  menuAfterRecent: () => [],

  // In the desktop app (externalLinks false) a link is its label and URL as text.
  ExternalLink: ({ href, external, children }) => (external ? h("a", { href }, children) : h("span", null, children, ": ", href)),

  desktop: () => nativeOpener.value,
  desktopRecentsChanged: () => nativeRecentsChanged.value,
  // Arrows, not the functions themselves: the shell and the store import each other, so read them when called.
  openDesktopFolder: () => openNativeFolder(),
  openDesktopRecent: (path) => openNativeRecent(path),
  openFolderKbd: "⌘O",
  cliSetup: () => cliSetup.value,

  recentCounts: (s) => `${s.screens} screens · ${s.flows} flows`,
  notice: () => null,

  pendingChanges: () => {
    const host = app.host.value;
    if (!(host instanceof ReadonlyHost)) return 0;
    const { changed, deleted } = host.downloadSummary();
    return changed.length + deleted.length;
  },
};
