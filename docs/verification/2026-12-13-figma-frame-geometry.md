# Figma frame geometry verification

- **Status:** Local gates passed; exact-head review pending
- **Date:** 2026-12-13
- **Related:** #108

Recorded-server tests failed before the geometry method/bounds type existed.
Metadata and geometry tests pass under the race detector with 100% statement
coverage. They verify deduplicated same-file batches, encoded opaque version
pinning, missing/null/mismatched nodes, nonpositive dimensions, invalid/mixed-file
preflight and credential-free failures. A depth-bound regression failed before
depth=1 prevented unnecessary descendant-tree reads. Complete lint passes.

Geometry shares the bounded JSON transport with metadata: fixed HTTPS origin,
redirect refusal, context cancellation/timeout, response size limit, typed HTTP
status and supplied retry duration, sanitized display and retained original causes.
The public API returns positive frame bounds keyed by canonical REST node identity;
it performs no render/download or filesystem operation.

At b63e1b2, `make ci build wasm` passed after the real capture/source guards and
metadata retry-duration fixes were inherited. The later bc7ece5 gate also passed.
Parent integration through d302fad changes documentation/history only: production
Go, manifests, web/core and examples are identical (git diff verified). The final
head runs the full gate/build again before publication, with its SHA in the PR.
Package READMEs cover installation, usage, configuration and development.

Not verified: live Figma, image export, scaling, downloads, cache, pull/check
commands, local writes, the Gantry chain or optional workflow. Those remain
separate layers; #108 remains open. No dependencies, locks, retries, assertions,
timeouts, capability guards or CI configuration changed in this layer.
