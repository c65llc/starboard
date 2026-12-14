# Comp batch planning delivery

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #108

1. Add failing consumer tests for canonical deduplication, deterministic ordering,
   collisions, duplicate targets, invalid boundaries and unchanged input.
2. Implement pure validation/grouping using the existing source parser and typed
   planning error. Preserve actionable original parser causes.
3. Require 100% domain coverage, lint and full gates before publication/review.

Before resuming the queued full gate, extend this pure planning layer with the
cache fingerprint defined in its ADR. Add failing semantic-change/cosmetic-link
consumer cases, then implement without filesystem or infrastructure dependencies.
