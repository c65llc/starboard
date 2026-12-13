# Comp batch planning verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #108

Consumer tests failed before batch planning existed. All planner cases now pass
with race detection and 100% package coverage; complete lint passes. Tests cover
canonical file/node deduplication across cosmetic URL differences, stable file,
screen and form-factor order, unchanged input, empty selections, invalid identity,
dimensions and portable PNG paths, duplicate targets, conflicting output paths
and retained URL-parser causes. Same-frame shared paths remain supported.

The complete gate is pending. No network, registry selector adapter, cache,
filesystem write or CLI pull/check integration was verified. No dependency,
lockfile, generated file or CI configuration changed. #108 remains open.
