# Comp export scale verification

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #108

Consumer tests failed before the pure planner existed. All cases now pass with
race detection and 100% statement coverage; complete lint passes. Width/height
selection, mixed targets, unchanged inputs, exact minimum/maximum scales and
pixel caps, invalid/non-finite geometry, overflow and shared-scale pixel overflow
are covered. No external dependency, lockfile, generated file or CI changed.

The ADR explains why original provider PNGs replace the initial downsampling
plan: Gantry already normalizes dimensions. `make ci build wasm` passed at
`c51f612b67210777c8807a502ab7fed12730e264`. The later parent integration
changes only five documentation files; source, manifests and build inputs are
unchanged. The final published head must pass the same complete gate.
No live render, planner/download integration, filesystem cache, CLI pull/check
or complete cross-tool workflow is verified here. #108 remains open.
