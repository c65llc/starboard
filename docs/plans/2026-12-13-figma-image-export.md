# Figma image export delivery

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #108

1. Write failing fake-server cases for one-request batching/deduplication, pinned
   version/scale/absolute bounds, missing nodes, malformed references, rate limits
   and safe opaque reference formatting.
2. Share batch preflight with geometry and implement image export without new
   dependencies, keeping fetching and local writes for later focused layers.
3. Run all metadata/geometry/export regressions, complete lint, coverage and full
   local gates before publication. Require exact-head clean Codex and all CI.
