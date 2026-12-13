# Figma image export verification

- **Status:** Local gates passed; exact-head review pending
- **Date:** 2026-12-13
- **Related:** #108

Recorded-server tests failed before RenderImages existed. They pass alongside
metadata and geometry cases with race detection and 100% statement coverage;
complete lint reports zero issues. Cases cover one-request same-file node
deduplication, pinned versions, finite scale/absolute-bounds parameters, invalid
preflight, missing/null/malformed references, provider failures and 429 with the
actual Retry-After duration. The transport retains fixed origin, redirect refusal,
context/timeout bounds and bounded JSON responses.

Returned image references are opaque. Ordinary/debug formatting and JSON omit
signed URLs; an explicit redacting MarshalJSON preserves this contract without
a lint suppression. No renderer URL is persisted or returned as CLI output by
this layer, and no image is downloaded or file written.

The complete gate/build passed at 87abbef, and the exact later bc80879 default
gate passed. Parent integration through 2332dfa changes documentation/history
only; production Go/manifests/web/core/examples remain identical (git diff
verified). The final head runs `make ci build wasm` again before publication;
its exact SHA/result belong in the PR evidence table.

Not verified: a live Figma account, CDN downloads, decoded pixel dimensions,
cache, primary PNG writes, CLI pull/check, Gantry or the optional workflow.
Those remain separately tested layers of open #108. No dependency, lockfile,
CI configuration, production budget, assertion or capability changes.
