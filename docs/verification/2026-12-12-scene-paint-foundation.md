# Shared paint foundation verification

- **Date:** 2026-12-12
- **Related:** #106

This layer shares the renderer's existing box/text finish decision through
`Style.PaintForRegion`. Failing-first tests preceded the helper; tests compare
all current kinds, neutral/themed and proposed states against actual widget SVG
boxes. Existing SVG goldens remain unchanged; the helper has 100% coverage.

Source 274e0862e5a3c478f7b78dcbc118b0540946c5b8 passed the complete coordinated
`CI=1 make ci web-e2e vscode-test site` gate: Go/race/coverage/lint/build/design/
docs/WASM vet, workspace builds and 39 core + 803 app + 53 extension units,
489 browser correctness + 6 serial performance cases, 43 native VS Code cases
across eight suites, and all 90 website cases. The existing 24 browser capability
skips remain. The subsequent merged-main integration has an identical tracked
tree; only this verification update and removal of a superseded repair note
follow the tested source.

The old Firefox wheel failure at 78a752d remains failed evidence. Its driver
repair is merged in #158, whose exact-head Codex and all CI, including Linux
browsers, passed. This feature still requires its own fresh head review and CI.

Scene JSON/core/bridge/CLI/MCP export are later layers. External design-tool
imports, native desktop interaction and signing were not verified here. This
paint extraction does not close #106 and adds no dependency or visual baseline.
