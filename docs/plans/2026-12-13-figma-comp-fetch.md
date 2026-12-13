# Comp fetch orchestration delivery

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #108

1. Add failing fake-provider consumer tests for file batching, version pinning,
   cache reuse/degradation, metadata-only check, invalid preflight and failures.
2. Implement application interfaces for metadata, geometry, images and cache;
   depend only on pure comp planning and standard-library context/error types.
3. Require complete coverage, lint and full local gates before publication.
