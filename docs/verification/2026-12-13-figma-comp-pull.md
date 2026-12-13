# Staged comp pull verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #108

Original combined consumer tests failed before orchestration existed. The check
and pull layers were split before publication. The separated pull now passes all
consumer tests with race detection and 100% package coverage, and complete lint.
A mechanical split initially omitted provider fields; they were restored before
this pass. Existing metadata-only tests remain unchanged in the parent layer.

Tests cover one metadata/geometry/image batch per file, deduplicated frames,
version/scale pinning, owned PNG buffers, cache hits/misses/stale versions, cache
failure warnings with original causes, invalid complete preflight, missing
providers, empty versions/geometry/images, render failure and discarding prior
staged changes after a later file fails. Cache warnings survive that failure.

The exact-head full local `make ci build wasm` gate is recorded in the PR
evidence table. No live Figma, cache persistence, file application,
CLI adapter or complete cross-tool workflow is verified. No dependency, lockfile,
generated file or CI configuration changed. #108 remains open.
