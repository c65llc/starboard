# Figma comp snapshot plan

Related: #108

1. Write failing consumer tests for immutable snapshots, source/PNG changes and
   missing state, overlap/unsafe-path preflight, bounded reads and original causes.
2. Implement read-only preparation and deterministic verification with typed
   conflicts. Run race coverage and lint, then full gates.
3. Add the write orchestration in a separate focused child PR. Keep active parent
   gates frozen; no primary writes or cache mutation belong in this layer.
