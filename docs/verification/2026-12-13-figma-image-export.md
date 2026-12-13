# Figma image export verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #108

The fake-server export tests failed first because RenderImages did not exist.
They now pass alongside every metadata and geometry regression, with race
detection and 100% package coverage. The complete linter passes. Tests cover
one-request deduplication, version/scale/absolute bounds, rejected preflight,
missing/null/malformed references, provider failures and 429 Retry-After.
Signed references stay out of ordinary/debug formatting and JSON. The initial
lint finding on intentional empty JSON was resolved with an explicit redacting
MarshalJSON method, without a suppression.

No dependencies, lockfiles, CI configuration or budgets changed. The complete
local gate is still pending after integrating parent review repairs. No live
Figma account, download, pixel sizing, cache, local PNG write, CLI pull/check,
or complete cross-tool workflow was verified in this layer. #108 remains open.
