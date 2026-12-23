// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The app's one agent chat, bound to the open project and the page's core.

import { effect, signal } from "@preact/signals";

import { getCore } from "../core.ts";
import { recorded } from "../screens/history.ts";
import { app } from "../store.ts";
import { browserKeys } from "./keys.ts";
import { createLocalChoice } from "./local.ts";
import type { LocalSession } from "./local.ts";
import type { KeyBackend } from "./keys.ts";
import { createSession } from "./session.ts";
import { createAgentSettings } from "./settings.ts";

export const agentSettings = createAgentSettings();

/** Where the key lives: the page's own, until the desktop entry installs the keychain's (src/desktop.tsx). */
export const agentKeys = signal<KeyBackend>(browserKeys(agentSettings));

/** A key is ready for the address in the settings; null while that is being checked. */
export const agentKeyReady = signal<boolean | null>(null);

/** refreshKeyReady asks the backend whether a key is ready for the current address. */
export async function refreshKeyReady(): Promise<void> {
  const url = agentSettings.settings.value.baseUrl;
  try {
    const ready = await agentKeys.value.hasKey(url);
    if (agentSettings.settings.value.baseUrl === url) agentKeyReady.value = ready;
  } catch {
    agentKeyReady.value = false;
  }
}

/** The user's own coding agent, run by the desktop app (src/desktop.tsx installs it); null elsewhere. */
export const localAgent = signal<LocalSession | null>(null);

/** Whether the panel talks to a provider with a key or to the local agent, and which one. */
export const localChoice = createLocalChoice(
  (() => {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  })(),
);

/** usingLocal: the panel talks to the local agent now. */
export function usingLocal(): boolean {
  return localAgent.value !== null && localChoice.choice.value.mode === "local";
}

/** The panel is open. */
export const agentOpen = signal(false);

/** The agent panel shows its settings (its Settings button, or the menu's Settings…). */
export const agentSettingsOpen = signal(false);

export const agent = createSession({
  core: getCore(),
  files: () => app.files.value,
  audit: (line) => agentKeys.value.audit(line),
  apply: (changes, expected) => recorded("Agent Change", (onChange) => app.applyChanges(changes, onChange, expected)),
  transport: (req) => agentKeys.value.transport(req),
  provider: () => agentSettings.settings.value,
  projectName: () => app.host.value?.name ?? "project",
  // Hosts delete only generated pages and flows (host/host.ts), and a flow only once git is known to have it, so undo leaves a file the agent created.
  canDelete: false,
});

// A chat belongs to one project: opening another, or closing it, starts afresh.
let lastHost = app.host.value;
effect(() => {
  const host = app.host.value;
  if (host === lastHost) return;
  lastHost = host;
  agent.reset();
  localAgent.value?.reset();
  if (!host) agentOpen.value = false;
});

/**
 * agentAvailable: the panel is offered in the browser and the desktop app.
 * The VS Code panel's own way in (the editor's models) comes later.
 */
export function agentAvailable(kind: string | undefined): boolean {
  return kind === "fsaccess" || kind === "readonly" || kind === "memory" || kind === "tauri";
}
