# Library widget token-link verification

- **Status:** Live
- **Date:** 2026-12-14
- **Related:** #134

The state tests first failed because applyLinkWidget did not exist. The action
now calls the existing core operation inside the app change queue. Focused state,
Library eligibility and button consumers pass 57 cases: exact before/after
recording, original refusals, late project switches, view-only download state,
owned/unlinked/declaration eligibility, duplicate clicks and an old completion
that must not unlock a newer pending request.

Real Chromium and WebKit cases link a valid declared widget by keyboard, verify
its token ID and style pick, undo to the exact original source, then redo. The
original intentionally malformed canvas fixture separately verifies the actionable
load-error refusal and unchanged source. Both paths require zero axe violations
and the shared test harness enforces the deployed CSP. No pixel baselines change.
The local preview uses the existing STARBOARD_E2E_PORT setting to preserve an
unrelated process listening on the default port.

Run the full make ci, build, wasm, workspace tests, browser matrix, native VS Code
suites and site before publishing; the PR table identifies the actual tested head
and results. The host layer separately exercises the real native extension read,
link and exact write grant against a real declared-token fixture.

Not verified: an actual native Library-button click, manual packaged desktop
interaction, hosted design accounts or every remaining command in #134. Browser
rendered controls and native host authorization are distinct evidence. The full
issue stays open for its other commands.
