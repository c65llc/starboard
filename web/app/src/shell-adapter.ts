// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Starboard's ShellHost (shell-host.ts): what the shared shell
// (components/AppShell.tsx, views/Open.tsx, shell.ts) knows of Starboard.
// This file is Starboard's own; the shell files are the same in Gantry and
// Airframe, whose adapters say the same things of them.

import { h } from "preact";
import { getCore } from "./core.ts";

import { ReadonlyHost } from "./host/readonly.ts";
import { navigate, route } from "./router.ts";
import type { Route } from "./router.ts";
import { chosen, newScreenOpen } from "./screens/editor.ts";
import { createWireframeExportMenu } from "./screens/wireframe-export-menu.ts";
import { wireframeTheme } from "./state/theme.ts";
import { projectCommand } from "./screens/history.ts";
import type { MenuCommand } from "./menu-commands.ts";
import type { ShellHost } from "./shell-host.ts";
import { app, hasPendingChanges, canCreateProject, cliSetup, nativeMenu, nativeOpener, nativeRecentsChanged, newProjectOpen, opening, openNativeFolder, openNativeRecent, projectCreation } from "./store.ts";

import { projectCommands, projectCommandDialog } from "./project-commands.ts";

// The menu source owns one app's controller; its getters remain lazy until a project opens.
const wireframeExport = createWireframeExportMenu({ state: () => app, core: getCore, route: () => route.value, choice: () => chosen.value, theme: () => wireframeTheme.theme.value });
if (import.meta.hot) import.meta.hot.dispose(() => wireframeExport.dispose());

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

/**
 * starboardCommands is Starboard's own commands for both menus: New
 * Screen… in File, and in Project the CLI's project commands (`starboard
 * lint --fix`, `fmt`, `generate`) on the open project. The editor's panel
 * in VS Code leaves the project commands to the extension's own core.
 */
export function starboardCommands(): MenuCommand[] {
  const host = app.host.value;
  const creation: MenuCommand[] = canCreateProject() ? [{
    id: "new-project", label: "New Project…", menu: "file", key: "Shift+CmdOrCtrl+N",
    enabled: !opening.value && !projectCreation.busy.value && !hasPendingChanges.value,
    run: () => { newProjectOpen.value = true; },
  }] : [];
  if (!host || app.model.value === null) return creation;
  const commands: MenuCommand[] = [
    ...creation,
    {
      id: "new-screen",
      label: "New Screen…",
      menu: "file",
      key: "CmdOrCtrl+N",
      run: () => {
        if (route.value.name !== "screens") navigate({ name: "screens" });
        newScreenOpen.value = true;
      },
    },
    wireframeExport.command(),
  ];
  const idle = (command: MenuCommand): MenuCommand => (projectCreation.busy.value || projectCommands.busy.value) ? { ...command, enabled: false } : command;
  if (host.kind === "vscode") return commands.map(idle);
  const commandsWithProjectActions: MenuCommand[] = [
    ...commands,
    ...(host.kind === "tauri" && host.canWrite && host.projectCommands ? [
      { id: "capture-screens", label: "Capture Screens…", menu: "project" as const, enabled: !hasPendingChanges.value && !opening.value, run: () => { projectCommandDialog.value = "capture"; } },
      { id: "base", label: "Base…", menu: "project" as const, enabled: !hasPendingChanges.value && !opening.value, run: () => { projectCommandDialog.value = "base"; } },
      { id: "agent-skills", label: "Set Up Agent Skills…", menu: "project" as const, enabled: !hasPendingChanges.value && !opening.value, run: () => { projectCommandDialog.value = "skills"; } },
    ] : []),
    { id: "fix", label: "Fix Problems", menu: "project", run: () => void projectCommand((c) => app.applyFix(c), "fixed") },
    { id: "format", label: "Format Files", menu: "project", run: () => void projectCommand((c) => app.applyFormat(c), "formatted") },
    { id: "generate", label: "Generate Pages", menu: "project", run: () => void projectCommand((c) => app.applyGenerate(c), "generated") },
  ];
  return commandsWithProjectActions.map(idle);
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
  commands: starboardCommands,
  get nativeMenu() {
    return nativeMenu.value;
  },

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
