# Version-pinned Figma frame geometry

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

Read bounds for a batch of frame URLs from one file through GET
/v1/files/:key/nodes. Derive and deduplicate node IDs through the offline parser,
validate every source before sending, and pin the query to the opaque metadata
version. Missing/null nodes, mismatched identities and nonpositive dimensions
fail with actionable, credential-safe causes. No render request or write occurs.

Reuse the bounded, authenticated, fixed-origin JSON transport for metadata and
geometry. Keep redirect refusal, cancellation, timeout, payload limit and rate
limit handling identical. Geometry informs a later image-export layer's one
file-wide render scale and unchanged provider PNGs (the scale ADR replaces
the initial per-target downsampling plan). Source layout and
frame aspect ratio are preserved; unsupported scale or image limits must produce
an explicit refusal rather than silently changing the design.
