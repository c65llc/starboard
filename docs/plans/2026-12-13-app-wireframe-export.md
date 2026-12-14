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
