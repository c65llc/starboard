# Figma frame geometry verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #108

Fake-server tests first failed because the geometry method and bounds type did
not exist. All metadata and geometry cases now pass with the race detector and
100% statement coverage. They verify deduplicated same-file batches, encoded
opaque version pinning, missing/null/mismatched nodes, nonpositive dimensions,
preflight refusal of invalid/mixed files and credential-free causes. A further
depth-bound regression failed first, then passed with depth=1 to avoid reading
unneeded descendant trees. Complete lint reports zero issues.

The JSON transport is shared with metadata and retains fixed HTTPS origin,
redirect refusal, timeout/cancellation, response limit, typed status/rate-limit
errors and safe display with underlying causes. New packages document setup,
usage, configuration and development in their READMEs.

Not verified: image export, scaling, downloading, caching, pull/check commands,
local writes, fixture-PNG Gantry fidelity or the optional workflow. Full local
gates and exact-head Codex/cloud CI are still required before publication. This
layer remains part of the open #108.
