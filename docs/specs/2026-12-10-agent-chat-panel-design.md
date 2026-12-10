# Agent chat panel: design

- **Status:** accepted (approved 2026-12-10); phase 1 implemented
- **Date:** 2026-12-10
- **Related:** [MCP server design](2026-11-27-mcp-server-design.md), [VS Code and desktop clients](2026-11-28-vscode-and-desktop-clients-design.md)

## Goal

A chat panel in each uijig app (Starboard, Airframe, Gantry) where the user
talks to the AI agent they prefer, and that agent reads and edits the app's
content through the app's own tools. Every change goes through the same
checked write as a hand edit.

## Decisions

1. **One tool catalog.** The MCP server's tool table is also exported
   through the wasm bridge (`agentTools`, `agentCall`), so the panel offers
   byte for byte the tools, schemas, validation and fencing the MCP server
   does. `agentCall` runs a tool on an in-memory copy of the files the page
   holds and returns the files it changed; it writes nothing.
   `starboard_generate` is left out: the app's Fix makes generated pages.
2. **Two kinds of agent.** API key (Anthropic, OpenAI, OpenAI-compatible),
   with the tool loop in the page; and, on the desktop, the user's own
   coding agent (Claude Code, Codex, Gemini CLI, any ACP agent) over the
   Agent Client Protocol, handed the bundled CLI's MCP server.
3. **Changes are proposals.** The agent's writes accumulate as one pending
   change set, overlaid on the files for its later reads. Apply goes through
   `state.applyChanges` with the texts the agent started from as `expected`,
   so a file changed meanwhile refuses the write. Undo is the reverse apply.
4. **Keys.** Browser: in memory, or local storage when the user ticks
   Remember. Desktop (phase 2): the OS keychain, read only by Rust, which
   makes the HTTPS call; the page never sees the key and its CSP stays
   IPC-only.
5. **Agent command (phase 3).** Comes only from the app's own settings,
   never from a project file, so a cloned repository cannot choose what runs.
6. **Raw HTTP, not provider SDKs.** The panel speaks two wire formats and,
   on the desktop, its requests are relayed by Rust, so a small typed
   request builder (`src/agent/providers.ts`) is used instead of the
   provider SDKs. Anthropic requests use the server-side refusal fallback
   (`fallbacks: "default"`) on models that take it.
7. **Per app.** Each app's agent gets that app's tools. Cross-app writes are
   out of scope.

## Phases

1. Starboard web: tool catalog, panel, API-key mode. (This change.)
2. Starboard desktop: keychain and Rust-relayed requests.
3. Starboard desktop: ACP local agents.
4. Airframe and Gantry: port 1 to 3; add Gantry's ruling-new and Airframe's
   token delete/rename tools.
5. VS Code panel: the editor's language models.
