# Figma PNG download delivery

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #108

1. Add failing public/private-address, pinned-dial, anonymous request, redirect,
   bounded-body, PNG-validation and safe-error regressions.
2. Implement a separate downloader using only the standard library. Keep the
   authenticated API transport out of download requests.
3. Run race tests, coverage, lint and the full gate. Publish a focused reviewed
   layer only after complete local validation; require clean Codex and all CI.
