# Figma-backed design comps

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108, #107

## Public contract

Existing global and per-form-factor string comp paths retain their meaning.
A per-form-factor value may instead be an object with required figma (a Figma
frame URL) and file (the committed PNG path), plus optional version (the opaque
Figma file version). Preserve this object through parse, format, Model properties,
structured edits and capture declarations. Offline comp/path/fidelity consumers
continue reading the committed file. Capture --comps must leave Figma-managed
comps unchanged and explain that comps pull owns them.

An offline comp-source-invalid rule checks HTTPS Figma design/file URLs, file/node
identity, credentials and malformed URL syntax. It never contacts Figma. Other
comp checks retain their existing behavior. No token belongs in source, output,
cache, exceptions or fixtures; FIGMA_TOKEN is read only from the environment.

## Pull and check

comps pull [--screen ID] validates selectors, paths and the complete source plan
before network work. Read file metadata once per file; use its version to pin
subsequent geometry/image requests. Deduplicate node IDs and batch image export
once per Figma file. A file-wide scale must cover the target form-factor sizes;
when scales differ, preserve provider PNGs at the sufficient file-wide scale
without changing source layout. See the scale ADR for the superseded downsampling
plan and Gantry normalization evidence.
Handle null/missing nodes, invalid/expired credentials, malformed/oversized payloads,
network errors and 429 Retry-After with actionable sanitized causes. Do not hide
failures with automatic unbounded retries.

Cache by source identity, version, target dimensions and committed image digest;
a changed URL or local image cannot accidentally reuse another frame's cache.
A derived cache failure must not break primary PNG/source writes. Before applying
network results, recheck source and output snapshots so late results cannot replace
newer files. Commit PNGs before recording their version, with each write atomic.
A failure must describe any completed writes accurately.

comps check uses file metadata and reports changed/unpulled versions without
rendering images or writing files. Lint remains offline. The existing comps
workflow gains an optional environment-secret-backed pull only in its final layer.

## Evidence and delivery

Each focused layer runs its full local gate before publication. Fake-server tests
cover image batching, caching/source changes, version pinning, 429, missing nodes,
expired tokens, hostile redirects, bounded downloads and token redaction. A fixture
PNG must flow through Gantry fidelity without new Gantry comp semantics. No new
external dependency or live credential is needed for the offline contract.

Authoritative API references (checked 2026-12-13):
- https://developers.figma.com/docs/rest-api/file-endpoints/
- https://developers.figma.com/docs/rest-api/rate-limits/

The images endpoint supports batched node IDs, a single scale and a version. File
metadata exposes the opaque version separately. This distinction guides batching
and stale-result protection; no fixed request allowance is promised.

Capture protection compares replacement-slot identities as well as authored paths.
An internal directory alias must not route planned cleanup, capture output or a
comp copy into a Figma-managed PNG. Unreadable or escaping parents are refused with
the original cause before planned screenshot mutations. Parent identities and
case-equivalent remaining paths are conservative portable-output conflicts; existing inode aliases also conflict, including filesystem-normalized names and
hardlinks. Final symlink contents are not followed. These checks make no
filesystem lock or protection claim against an arbitrary capture command.
