# Batched Figma PNG export

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

Render a deduplicated same-file set of frame URLs through one GET
/v1/images/:key request, pinned to the metadata version. Request PNG at one
finite scale from 0.01 to 4 and use_absolute_bounds=true so the exported bounds
match the geometry used for sizing. Validate every source before sending.

Missing, null, empty or unusable image references fail with named-node next
steps. Never return a partial successful batch as complete. Provider error
bodies and signed download URLs stay out of diagnostics. RenderedImage is an
opaque reference whose ordinary and debug representations omit its address;
actual fetching belongs to a later bounded anonymous/public-network downloader.
No local file is written by this layer and no render retry is automatic.

The shared JSON request boundary retains authentication, response limits,
cancellation, timeout, redirect refusal and 429 Retry-After behavior. Reuse the
same source-batch preflight for geometry and image export.

Checked 2026-12-13 against [Figma file endpoints](https://developers.figma.com/docs/rest-api/file-endpoints/):
the endpoint supports one scale, version, absolute bounds and multiple node IDs;
a null image means the node is missing or unrenderable. The 32-megapixel service
limit is enforced separately when downloading/planning output dimensions.
