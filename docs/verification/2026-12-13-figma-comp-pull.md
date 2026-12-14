# Comp PNG provider contracts verification

- **Status:** Contracts compiled; orchestration follows in a dependent layer
- **Date:** 2026-12-13
- **Related:** #108

Provider interfaces describe pinned frame bounds, validated rendered PNG bytes
and optional verified cache reuse. Change/Result carry owned staged buffers and
retained warnings. Consumer function adapters compile against all three minimal
interfaces; existing metadata-only use-case tests remain unchanged.

The original orchestration grew beyond the focused review size when regressions
exposed shared-output cache invalidation. Its implementation, full consumer suite
and fix are retained in a dependent layer. This layer defines no Pull operation,
performs no IO and introduces no dependency, lock, generated file or CI change.
The exact-head full `make ci build wasm` result is recorded in PR evidence before
publication. No statement coverage floor or test assertion was relaxed.

Not verified by these contracts: provider behavior, PNG staging/cache orchestration,
filesystem writes, CLI, real accounts, Gantry or Corten. Those remain required
subsequent layers; #108 stays open.
