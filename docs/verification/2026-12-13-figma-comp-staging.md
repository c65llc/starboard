# Version-pinned PNG staging verification

- **Status:** Consumer regressions verified; full exact-head gate before publication
- **Date:** 2026-12-13
- **Related:** #108

The original consumer suite failed before Pull orchestration existed. Race tests
now cover one metadata/geometry/image batch per file, version/scale pinning,
canonical node deduplication, independent staged buffers, cache hits/misses and
original-cause warnings, complete preflight, omitted provider data and discarding
all earlier staged changes after a later failure.

Two additional shared-output regressions first requested scale 1 when a reused
large target needed scale 4. Rewriting an exact or Unicode-case-equivalent PNG
slot now refreshes every selected user of that slot, includes their dimensions
in scale planning, preserves authored order and retains unrelated cache hits.
Both pass with the full race suite at 100% compsync statement coverage. The
exact-head `make ci build wasm` result is recorded in PR evidence before pushing.
No source/cache/project file is written by this use case.

Not verified: decoded PNG resolution (the next focused layer), persistent cache,
filesystem application, real Figma/CDN, CLI, hosted workflow or Corten. No new
dependency, lock, generated file, CI configuration, assertion, deadline, retry or
coverage-floor change. #108 remains open until all remaining layers are verified.
