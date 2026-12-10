# Verification: agent chat panel (web and desktop)

- **Date:** 2026-12-10
- **Change:** the web app's Agent panel and the wasm bridge's agentTools/agentCall
- **Code:** `internal/mcp/agent.go`, `internal/wasmbridge/bridge.go`, `web/core/src/client.ts`, `web/app/src/agent/`, `web/app/src/components/AgentPanel.tsx`, `web/desktop/src-tauri/src/agent.rs`

## Verified

| Check | How | Result |
|-------|-----|--------|
| The panel's tools are the MCP server's, less generate; a call returns changes and leaves the files alone; tool errors are results | `internal/mcp/agent_test.go`, `internal/wasmbridge` tests, `web/core/test/core.test.ts` on the real wasm | pass |
| Anthropic and OpenAI request and response mapping, history kept whole (thinking blocks), refusal and length stops, errors | `web/app/test/unit/agent.test.ts` | pass |
| Keys: only over https or to localhost, in the provider's header, never in storage unless asked | unit tests | pass |
| Pending changes overlay the agent's reads; apply is refused when files changed; undo; discard; stop; step cap | unit tests | pass |
| End to end in Chromium against a stand-in API: settings, chat, diff, apply, undo; axe 0 and CSP 0 | `web/app/e2e/agent.spec.ts` | pass |
| Desktop: keys filed by origin and used only there; only the provider's path and allowed headers; https or localhost; bad keys, a broken keychain and unknown request fields refused | `cargo test agent` | pass |
| Desktop: the page's backend sends requests without a key and checks and saves keys through Rust | unit tests | pass |
| Desktop: clippy with warnings as errors, rustfmt; new crates at least 3 days old | `cargo clippy --all-targets -- -D warnings` (Linux), crates.io dates | pass |
| Bundle and wasm size budgets | `test/unit/budget.test.ts` | pass |

## Not verified

- A real provider. Requests were checked against a stand-in that answers in each API's documented shape; no live Anthropic, OpenAI, OpenRouter or Ollama call was made.
- WebKit and Firefox locally (CI runs WebKit; Firefox runs only the view-only specs).
- The desktop app's keychain on a real desktop: saving, reading and replacing a key in macOS Keychain, Windows Credential Manager and a Linux Secret Service, and the panel end to end in the app window. The container has no keychain or display.
- The VS Code panel, which does not offer the panel yet.
