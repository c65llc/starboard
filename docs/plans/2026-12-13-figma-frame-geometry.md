# Figma frame geometry delivery

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #108

1. Write failing fake-server cases for batching, deduplication, version pinning,
   missing nodes, invalid bounds and preflight refusal of mixed/invalid sources.
2. Extract the existing JSON request boundary without changing its guarantees;
   implement the geometry method with no new dependency.
3. Run all metadata regressions, geometry coverage, complete lint and full gates.
   Publish as one focused native-stack layer after its parent passes review.
