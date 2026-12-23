// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The desktop build's entry (vite.config.desktop.ts): the whole web app in
// the desktop app's window (web/desktop), with the tauri host
// (host/tauri.ts) in place of the browser's. Open offers the app's own
// folder dialog and recent projects, both from Rust (store.ts
// nativeOpener), and a folder the app was started with opens at once; the
// app's menu (File → Open Folder…, Open Recent) opens through the same
// actions (menu-open), and its Edit → Undo and Redo reach the canvas or
// the focused text field (menu-undo, menu-redo; host/desktop-edit.ts), as
// Cmd/Ctrl+Z does, each press once. A change on disk to the open project reloads it
// (files-changed), a file made or deleted included; Rust watches a project
// once it shows here (followOpened). File → Close Project goes back to the
// start screen (menu-close). The window never leaves the app, so About
// gives its addresses as text (D16), and the version is in the native
// About panel (menu.rs). No
// service worker is registered (startPwa is the browser entry's alone):
// the app is already local, and the update prompt never shows. Core runs
// in the page's worker, as in the browser.

import { render } from "preact";
import { effect, signal } from "@preact/signals";

import "./generated/chrome.css";
import "./app.css";
import { App } from "./App.tsx";
import { desktopKeys } from "./agent/keys.ts";
import { createLocalSession } from "./agent/local.ts";
import { agentKeys, localAgent } from "./agent/store.ts";
import { getCore } from "./core.ts";
import { answerFilesChanged, desktopOpener, followDesign, followOpened, followProject, onMenuClose, onMenuOpen, tauriBridge, tauriCliSetup, tauriEvents, tauriNativeMenu, TauriHost } from "./host/tauri.ts";
import { connectHistory, followUndoLabels, refreshHistory } from "./file-history.ts";
import { startRouter } from "./router.ts";
import { checkFailedNotice } from "./state.ts";
import { app, cliSetup, fromMenu, nativeMenu, nativeOpener, openNativeArg, openNativeFolder, openNativeRecent } from "./store.ts";
import { DesktopEdits, onMenuEdit } from "./host/desktop-edit.ts";
import { followMacChrome, followTitle, tauriWindow } from "./host/window-chrome.ts";
import { closeProject } from "./shell.ts";
import { connectGitAccess, gitAccess } from "./host/git-access.ts";
import { shellHost, starboardStudioEntries, startStudioLinks } from "./shell-adapter.ts";
import { studioBridge } from "./state/studio.ts";

startRouter();
const events = tauriEvents();
// The agent panel's key is the keychain's, read only by Rust (src-tauri/src/agent.rs).
agentKeys.value = desktopKeys(tauriBridge());
// The user's own coding agent, run by Rust in the project's folder (src-tauri/src/acp.rs).
localAgent.value = createLocalSession({
  bridge: { invoke: (cmd, args) => tauriBridge().invoke(cmd, args), listen: (event, handler) => events.listen(event, handler) },
  rootId: () => {
    const host = app.host.value;
    return host?.kind === "tauri" && "rootId" in host && typeof host.rootId === "number" ? host.rootId : null;
  },
});
nativeOpener.value = desktopOpener(tauriBridge(), (files) => getCore().scope(files));
// The start screen offers the `starboard` command until it is installed (src-tauri/src/cli.rs).
cliSetup.value = tauriCliSetup(tauriBridge(), events);
// The menu bar shows the page's own commands (menu-commands.ts): the shell keeps it in step.
nativeMenu.value = tauriNativeMenu(tauriBridge(), events);
// Settings… holds the app-wide Git access switch, kept by Rust (src-tauri/src/git_access.rs).
void connectGitAccess((cmd, args) => tauriBridge().invoke(cmd, args));

// History and git: Rust keeps the versions of the project's files, and reads git (src-tauri/src/history.rs).
connectHistory({
  invoke: (cmd, args) => tauriBridge().invoke(cmd, args),
  rootId: () => {
    const host = app.host.value;
    return host instanceof TauriHost ? host.rootId : null;
  },
  project: shellHost.history,
});
// Edit → Undo and Redo say what they would take.
followUndoLabels(shellHost.history, (labels) => tauriBridge().invoke("menu_undo", { labels }), document);

// An agent or an editor may have changed the files: when Rust's watcher
// says the open project changed on disk (files-changed), a file made or
// deleted in a folder core reads reads the project again, and otherwise
// the files read are checked (followProject). Focus gives the same answer
// (the browser entry checks the files read on focus; state also checks
// before each save), so a change the watcher skips (under node_modules,
// say) shows when the window comes to the front, a file made or deleted
// included. The stamps decide whether anything changed, so the app's own
// writes reload nothing, and an edit being saved is kept.
const showCheckFailed = (err: unknown) => {
  app.notice.value = checkFailedNotice(err);
};
addEventListener("focus", () => void answerFilesChanged(app).catch(showCheckFailed));
// A commit made in a terminal changes what git has, and no file.
addEventListener("focus", refreshHistory);
followProject(events, app, showCheckFailed).catch((err: unknown) => {
  console.warn("Starboard could not follow the project on disk; it checks on focus instead.", err);
});
// Rust watches a project only once it shows here (D17): an open that
// fails as the project is read keeps the one shown, and its watch.
followOpened(app.host, (err: unknown) => {
  console.warn("Starboard could not follow the project on disk; it checks on focus instead.", err);
});
// The design contract often lives under a folder the watcher skips; Rust is told to follow it.
followDesign(app.host, app.model, (err: unknown) => {
  console.warn("Starboard could not watch the design system's tokens; it checks on focus instead.", err);
});
// The menu's Open Folder… and Open Recent, as the start screen's buttons; a
// failed open with a project open is the notice (fromMenu).
onMenuOpen(events, { folder: fromMenu(openNativeFolder), recent: fromMenu(openNativeRecent) }).catch((err: unknown) => {
  console.warn("Starboard could not follow the app's menu; open projects from the start screen instead.", err);
});

// File → Close Project (⇧⌘W), as the project menu's Close Project: back to the start screen.
onMenuClose(events, () => closeProject()).catch((err: unknown) => {
  console.warn("Starboard could not follow the app's File menu; close the project from the project menu instead.", err);
});

// Edit → Undo and Redo, and the undo keys: the page's own handlers, each press once (#32).
const edits = new DesktopEdits({
  execCommand: (step) => void document.execCommand(step),
  now: () => performance.now(),
  // CodeMirror's own test for which modifier Mod is.
  mac: /Mac/.test(navigator.platform),
});
edits.listen(window);
onMenuEdit(events, edits, document).catch((err: unknown) => {
  console.warn("Starboard could not follow the app's Edit menu; use the toolbar's Undo and Redo instead.", err);
});

// macOS draws the window's traffic lights over the page (main.rs, the overlay
// title bar): the chrome leaves room for them (the titlebar mode, data-chrome),
// but for in full screen, where macOS hides them.
if (/Mac/.test(navigator.platform)) {
  const branch = signal<string | null>(null);
  const projectPath = signal<string | null>(null);
  const bridge = tauriBridge();
  startStudioLinks({
    app: "starboard",
    invoke: (command, args) => bridge.invoke(command, args),
    root: () => {
      const host = app.host.value;
      return host instanceof TauriHost ? host.rootId : undefined;
    },
    localEntries: () => app.currentModel.value === null ? null : starboardStudioEntries(),
    notice: message => { app.notice.value = message; },
  });
  effect(() => {
    const host = app.host.value;
    // Turning Git access off or on shows or hides the branch at once.
    void gitAccess.value?.denied;
    branch.value = null;
    projectPath.value = null;
    if (!(host instanceof TauriHost)) return;
    let request = 0;
    const refresh = () => {
      const at = ++request;
      void bridge.invoke("studio_path", { rootId: host.rootId }).then(
        value => { if (at === request) projectPath.value = typeof value === "string" ? value : null; },
        error => console.warn("Starboard could not read the opened project’s folder path.", error),
      );
      void bridge.invoke("studio_branch", { rootId: host.rootId }).then(
        value => {
          if (at === request) branch.value = typeof value === "string" ? value : null;
        },
        error => console.warn("Starboard could not read the opened project's branch.", error),
      );
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      request++;
      window.removeEventListener("focus", refresh);
    };
  });
  studioBridge.value = {
    projectPath: () => projectPath.value,
    persistence: () => app.host.value?.kind === "memory"
      ? { label: "Example Sandbox", detail: "Example edits are held in this session. Open a folder to save changes to disk." }
      : { label: branch.value ? "Disk · " + branch.value : "Disk", detail: "Changes are written to the opened project folder." },
  };
  followMacChrome(tauriWindow(), document.documentElement).catch((err: unknown) => {
    console.warn("Starboard could not follow the window into full screen; the toolbar keeps room for the window's buttons there.", err);
  });
}

// The native window takes the page's title, which names the open project.
followTitle(tauriWindow(), document);

const root = document.getElementById("app");
// About's Docs and Source show as text: the window never leaves the app (D16).
if (root) render(<App externalLinks={false} />, root);

// A folder named on the command line opens at once; without one, Open shows.
void openNativeArg();
