# Batched comp fetch and version check use cases

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

Validate the complete comp selection before network activity. Check reads metadata
once per file and reports changed/unpulled versions without rendering or writes.
Pull pins geometry and one deduplicated image export per file to that metadata
version, using pure scale planning. Return staged PNG/version changes, never write.

A reuse checker may skip a target only when its recorded source version matches
current metadata; it must verify source identity, target dimensions and local PNG
digest. Cache errors are warnings with original causes and trigger fresh fetching.
An absent checker means a cold cache. Provider failures retain causes, reject empty
versions/missing geometry/missing images and return no staged changes on failure.
All actual filesystem application and final snapshot checks belong to later layers.
