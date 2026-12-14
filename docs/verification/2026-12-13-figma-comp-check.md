# Comp metadata check use-case verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #108

The original fetch/check consumer tests failed before the use cases existed. The
combined implementation passed race tests at 100% coverage and complete lint.
It is split before publication to keep review sizes focused. This first layer
contains metadata-only checks: one request per file, changed/unpulled versions,
empty selections, complete preflight, missing configuration, empty provider
versions and retained actionable causes. The separated source requires its own
complete validation before publication.

No rendering, cache, filesystem writes or CLI integration is included here.
No dependency, lockfile, generated file or CI configuration changed. #108 remains open.
