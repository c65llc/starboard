// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Starboard's ShellHost (shell-host.ts): what the shared shell
// (components/AppShell.tsx, views/Open.tsx, shell.ts) knows of Starboard.
// This file is Starboard's own; the shell files are the same in Gantry and
// Airframe, whose adapters say the same things of them.

import { h } from "preact";
import type { Region } from "@c65llc/starboard-core";
import { recordOf } from "./arrival.ts";
import { getCore } from "./core.ts";
import { countDrafts } from "./drafts.ts";
import { flowPreviewIssue } from "./flows/preview-state.ts";

import { ReadonlyHost } from "./host/readonly.ts";
import { navigate, route, withoutProblems } from "./router.ts";
import type { Route } from "./router.ts";
import { chosen, chosenState, goTo, newScreenOpen } from "./screens/editor.ts";
import { createWireframeExportMenu } from "./screens/wireframe-export-menu.ts";
import { studioBridge } from "./state/studio.ts";
import { wireframeTheme } from "./state/theme.ts";
import { projectCommand, recorded, redoLabel, undoLabel } from "./screens/history.ts";
import { saveStatus, words } from "./screens/editor.ts";
import { screenDraft } from "./screens/studio-draft.ts";
import type { MenuCommand } from "./menu-commands.ts";
import type { ShellHost, ShellStudio } from "./shell-host.ts";
import type { StudioEntry } from "./studio.ts";
import { CONFIG_FILE, DEFAULT_CONTENT, inContent } from "./host/host.ts";
import { createSuiteLinks } from "./host/suite-catalog.ts";
import { app, hasDraftOf, hasPendingChanges, canCreateProject, cliSetup, nativeMenu, nativeOpener, nativeRecentsChanged, newProjectOpen, opening, openNativeFolder, openNativeRecent, projectCreation } from "./store.ts";

import { projectCommands, projectCommandDialog } from "./project-commands.ts";

// The menu source owns one app's controller; its getters remain lazy until a project opens.
const wireframeExport = createWireframeExportMenu({ state: () => app, core: getCore, route: () => route.value, choice: () => chosen.value, stateChoice: () => chosenState.value, theme: () => wireframeTheme.theme.value });
if (import.meta.hot) import.meta.hot.dispose(() => wireframeExport.dispose());

/** subtitleFor is what the toolbar says under the project's name: the selection, or the view. */
export function subtitleFor(r: Route, readonly: boolean): string {
  const model = app.model.value;
  let what = shellHost.views.find((v) => v.match.includes(r.name))?.label ?? "";
  if (r.name === "screens") {
    const s = r.screen ? model?.screens.find((x) => x.id === r.screen) : model?.screens[0];
    if (s) what = s.title && s.title !== s.id ? `${s.title} · ${s.id}` : s.id;
  } else if (r.name === "play") {
    const s = model?.screens.find((x) => x.id === r.screen);
    what = `Play · ${s?.title || r.screen}`;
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

const suiteLinks = createSuiteLinks();
export const { start: startStudioLinks, hasSuiteRecord, jumpToSuiteRecord } = suiteLinks;

function* treeRegions(regions: Region[]): Generator<Region> {
  for (const region of regions) {
    yield region;
    yield* treeRegions(region.children);
    if (region.item) yield* treeRegions([region.item]);
  }
}

/** Screen, region and flow commands from the workspace model already on screen. */
export function starboardStudioEntries(): StudioEntry[] {
  const model = app.model.value;
  if (!model) return [];
  const entries: StudioEntry[] = [];
  for (const screen of model.screens) {
    entries.push({
      app: "starboard", kind: "screen", id: screen.id, label: screen.title || screen.id, detail: screen.id,
      run: () => goTo({ kind: "screen", screen: screen.id }),
    });
    // Index the shared layout first only when a configured form factor displays it.
    const shared = screen.formFactors.find(formFactor => !(formFactor in screen.layouts));
    const formFactors = screen.formFactors.filter(formFactor => formFactor in screen.layouts);
    if (shared) formFactors.unshift(shared);
    const seen = new Set<string>();
    for (const formFactor of formFactors) {
      for (const region of treeRegions(screen.layouts[formFactor] ?? screen.layout)) {
        if (!region.name || seen.has(region.name)) continue;
        seen.add(region.name);
        const id = screen.id + "#" + region.name;
        entries.push({
          app: "starboard", kind: "region", id, label: region.label || region.name, detail: id,
          run: () => goTo({ kind: "screen", screen: screen.id, region: region.path, formFactor }),
        });
      }
    }
  }
  for (const flow of model.flows) entries.push({
    app: "starboard", kind: "flow", id: flow.id, label: flow.title || flow.id, detail: flow.id,
    run: () => navigate({ name: "flowWalk", flow: flow.id }),
  });
  return entries;
}

const visibleFlowPreviewIssue = () => {
  const current = route.value;
  return current.name === "flowEdit" && current.flow === flowPreviewIssue.value ? current.flow : null;
};

const studio: ShellStudio = {
  app: "starboard",
  projectPath: () => studioBridge.value?.projectPath() ?? null,
  persistence: () => studioBridge.value?.persistence() ?? { label: "Disk", detail: "Changes are written to the opened folder." },
  entries: () => [...starboardStudioEntries(), ...suiteLinks.entries()],
  wideStage: r => r.name === "flowWalk" || r.name === "map" || r.name === "play",
  status: () => {
    const lint = app.lint.value;
    if (visibleFlowPreviewIssue()) {
      const issues = (lint?.errors ?? 0) + (lint?.warnings ?? 0);
      const count = issues === 1 ? "1 project issue" : issues + " project issues";
      return {
        text: issues ? "1 preview error · " + count : "1 preview error",
        label: issues ? "Flow diagram preview unavailable, " + count : "Flow diagram preview unavailable",
        tone: "error",
      };
    }
    if (!lint || lint.errors || lint.warnings) return undefined;
    const count = screenDraft.value?.ops.length ?? 0;
    if (count > 0) {
      const text = count === 1 ? "1 pending change" : count + " pending changes";
      return { text, label: text, tone: "warn" };
    }
    const synced = app.host.value?.kind === "tauri" && !app.dirty.value.size;
    return { text: synced ? "Synced · 0 issues" : "0 issues", label: synced ? "Synced, no project issues" : "No project issues", tone: "ok" };
  },
};

/**
 * historyFiles is the open project's files History keeps: starboard.yaml and
 * what people write under the content root, which is all the app may write
 * back. Not the generated pages, hidden folders (vendored copies among them),
 * or the code and pictures a project names, whose text the app never has.
 */
function historyFiles(): Record<string, string> {
  const content = app.host.value?.content ?? DEFAULT_CONTENT;
  const listed = app.host.value?.listedOnly?.() ?? new Set<string>();
  const isKept = (path: string) => path === CONFIG_FILE || (inContent(path, content) && !app.isGenerated(path) && !listed.has(path) && !path.split("/").some((part) => part.startsWith(".")));
  return Object.fromEntries(Object.entries(app.files.value).filter(([path]) => isKept(path)));
}

/** recordShowing is the flow showing and its file, or the screen or widget and the one they are all in. */
function recordShowing(): { name: string; files: string[] } | null {
  const model = app.model.value;
  const r = route.value;
  if (!model) return null;
  if (r.name === "flowEdit" || r.name === "flowWalk") {
    const flow = model.flows.find((f) => f.id === r.flow);
    return flow ? { name: flow.title || flow.id, files: [flow.file] } : null;
  }
  if (r.name !== "screens" && r.name !== "widgets" && r.name !== "play") return null;
  const file = Object.keys(app.files.value).find((path) => /(^|\/)screens\.yaml$/.test(path));
  return file ? { name: "Screens and Widgets", files: [file] } : null;
}

export const shellHost: ShellHost = {
  get studio() { return studioBridge.value ? studio : undefined; },
  name: "Starboard",
  tagline: "Screens and flows, as plain files.",
  docs: "https://starboard.uijig.com",
  source: "https://github.com/c65llc/starboard",
  iconUrl: `${import.meta.env.BASE_URL}icons/icon-192.png`,
  projectFile: "starboard.yaml",

  views: [
    { label: "Gallery", to: { name: "gallery" }, match: ["gallery"] },
    { label: "Screens", to: { name: "screens" }, match: ["screens", "widgets", "play"] },
    { label: "Flows", to: { name: "flows" }, match: ["flows", "flowEdit", "flowWalk"] },
    { label: "App map", to: { name: "map" }, match: ["map"] },
  ],
  subtitle: subtitleFor,
  get problems(): ShellHost["problems"] {
    const flow = studioBridge.value ? visibleFlowPreviewIssue() : null;
    if (flow) return { to: { name: "flowEdit", flow }, isView: false };
    // Over the view that shows, which stays; pressed again, it closes.
    return { to: route.value.problems ? withoutProblems(route.value) : { ...route.value, problems: true }, isView: false };
  },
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
  linkedTo: () => recordOf(route.value),
  notice: () => null,

  history: {
    files: historyFiles,
    reads: () => app.reads.value,
    record: recordShowing,
    undoLabel: () => undoLabel.value,
    redoLabel: () => redoLabel.value,
    problems: (texts) => app.newErrors(texts),
    restore: async (label, texts, shown) => {
      if (screenDraft.peek()) return "Not restored: save or discard the draft in Screens first, then restore.";
      const drafted = Object.keys(texts).find(hasDraftOf);
      if (drafted !== undefined) return `Not restored: what you typed in ${drafted} is not saved yet. Save it or take it back in Flows, then restore.`;
      const outcome = await recorded(label, (onChange) => app.applyRestore(texts, shown, onChange));
      if (outcome !== "saved" && outcome !== "pending") return app.notice.peek() ?? words(outcome);
      saveStatus.value = "Restored";
      return null;
    },
  },

  pendingChanges: () => {
    const draftCount = (screenDraft.value?.ops.length ?? 0) + countDrafts();
    const host = app.host.value;
    if (!(host instanceof ReadonlyHost)) return draftCount;
    const { changed, deleted } = host.downloadSummary();
    return draftCount + changed.length + deleted.length;
  },
};
