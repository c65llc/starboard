# Pulling Figma comp PNGs from the CLI

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108, #187

Add `starboard comps pull [--screen ID]... [--json]`, reusing complete selector,
source/path and configured-size preflight before provider construction. Capture
all loaded source and selected output snapshots before HTTP. Metadata remains one
request per provider file; render/download only cache misses through the existing
application use case. Apply all original PNG bytes before registry versions, with
snapshot checks and accurate completed file paths on any partial failure.

After successful primary Apply, record derived cache entries with expected image
digests computed from immutable staged PNGs. Cache read/write/digest failures are
visible warnings preserving original causes and never invalidate completed primary
writes. No provider failure returns staged changes to write. Empty selection needs
no Figma token, provider, snapshot mutation or cache write.

Machine reports expose written paths, reused target identity/path and warnings,
not URLs, tokens, signed references or image bytes. Partial write failures retain
completed paths in the report with a nonzero exit and actionable stderr; no rollback
is implied. The report is JSON-safe for a later restricted workflow artifact.
Use a per-invocation trusted service factory and a narrow filesystem/write port in
the controller for deterministic host/cache failure tests, never endpoint override
flags or global transport mutation. Full gates remain pending #187's release fix.
