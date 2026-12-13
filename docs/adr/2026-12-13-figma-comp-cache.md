# Fingerprint derived comp cache records

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108
- **Extends:** Deterministic comp batches and source identity

## Context

A file version alone cannot detect a changed source URL, target dimensions or
manually edited committed PNG. Cached raw frame/download URLs also add needless
sharing or signed-reference data to private state.

## Decision

Use a versioned SHA-256 fingerprint over canonical file/node identity, screen,
form factor, normalized destination, target dimensions, remote version and the
current PNG SHA-256 digest. Cosmetic URL/title/share differences do not invalidate
identity; semantic changes do. Validate inputs before computing the fingerprint.
The eventual bounded derived cache stores fingerprints, never raw/signed URLs or
credentials. Missing/stale/cache failures fetch fresh and do not block primary
writes; metadata-only check never uses this cache.

## Consequences

Reuse requires reading the committed PNG digest. A cache-format/key-version change
invalidates old records safely. This fingerprint is a cache identity, not an
artifact authenticity or authorization mechanism. Storage/application follows in
another layer; no public source schema or dependency changes.
