# App wireframe export plan

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #134

1. Write failing tests for selected screen/form-factor and widget export plans,
   invalid/missing selections, exact renderer/theme arguments and safe filenames.
   Implement the application boundary without host side effects or dependencies.
2. Add tested native/VS Code save boundaries and browser download support. Keep
   dialog/file operations at the host boundary and preserve cancel/error causes.
3. Add a per-controller request identity, current-snapshot guard and File menu
   command through Starboard's adapter, preserving shared shell files unchanged.
4. Verify actual rendered menu-to-SVG flows with the existing Playwright/CSP/axe
   harness. Browser plugin not available; use the repository's regular Playwright.
   Check page identity, meaningful content, console/overlay health and screenshots.
5. Run full local build/gates, publish focused draft PRs, request current-head
   Codex review, pass every CI job and merge through the protected queue.

The other #134 commands (New Project, Capture Screens, Link to Tokens, Base and
Set Up Agent Skills) remain required independent work.

## VS Code save layers

1. Add failing-first consumer tests for bounded, per-panel exact-byte/source
   authorization, one-use claims and invalidated in-flight render receipts.
   Implement the fingerprint log using Node's existing crypto library.
2. Add guarded panel messages, record only authoritative screen/widget render
   responses, invalidate on reread/change/dispose, and use the extension save
   dialog with current-source and dirty-buffer checks before exact UTF-8 writes.
3. Verify forged messages, cancellation, stale renders/dialogs and real editor
   buffers in the existing extension harness; expose the menu through VscodeHost.
   Run full builds/gates and current-head review/CI for each focused layer.

4. Cover the actual embed header separately: a native regression first failed
   because File did not exist. Add a small embed-only File menu backed by the
   existing export command; verify keyboard/focus and disabled state, then click
   it in the real VS Code webview and compare saved bytes and unchanged sources.
