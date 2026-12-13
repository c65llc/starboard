# Test-driver completion contract

- **Status:** Active
- **Date:** 2026-12-12
- **Related:** #139, #153, #154, #156, #157

A URL change is not the end of screen selection: the driver waits until the
picker restores focus before the next gesture. Every library-arrow step must
keep a focused row and retain its existing ring-clearance/scroll assertions.
Wheel modifiers remain held until the existing zoom assertion acknowledges the
gesture; finally releases the key. Pointer anchors, plain-wheel pan/no-zoom,
worker-post counts, page scroll, axe/CSP and deadlines remain unchanged.

Native VS Code profiles use short unique OS temporary paths independent of the
checkout. After each suite, preserve the entire disposable profile in the
existing test-results artifact directory, then clean it. Collection failures
retain the temporary profile and report the original cause without masking the
suite's result. No personal browser or editor profile is read.

Acceptance requires targeted browser cases, full browser/performance checks and
all native VS Code suites on the combined main source, plus current-head Codex
review and all CI. Existing failures remain negative evidence; no retries,
sleeps, skips, dependency upgrades, coverage changes or baseline changes are used.

After undo restores file bytes, the library cancellation driver also waits for
the canvas to finish redrawing before its next pointer gesture (#157). File
persistence alone does not acknowledge fresh geometry.
