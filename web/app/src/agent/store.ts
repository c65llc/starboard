// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The app's one agent chat, bound to the open project and the page's core.

import { effect, signal } from "@preact/signals";

import { getCore } from "../core.ts";
import { app } from "../store.ts";
import { createSession } from "./session.ts";
import { createAgentSettings } from "./settings.ts";
import { fetchTransport } from "./transport.ts";

export const agentSettings = createAgentSettings();

/** The panel is open. */
export const agentOpen = signal(false);

export const agent = createSession({
  core: getCore(),
  files: () => app.files.value,
  apply: (changes, expected) => app.applyChanges(changes, undefined, expected),
  transport: fetchTransport(() => agentSettings.key.value),
  provider: () => agentSettings.settings.value,
  projectName: () => app.host.value?.name ?? "project",
});

// A chat belongs to one project: opening another, or closing it, starts afresh.
let lastHost = app.host.value;
effect(() => {
  const host = app.host.value;
  if (host === lastHost) return;
  lastHost = host;
  agent.reset();
  if (!host) agentOpen.value = false;
});

/**
 * agentAvailable: the panel is offered where the page can reach a provider
 * itself. The desktop app's and the VS Code panel's own ways in (their key
 * stores) come later; until then they do not offer it.
 */
export function agentAvailable(kind: string | undefined): boolean {
  return kind === "fsaccess" || kind === "readonly" || kind === "memory";
}
