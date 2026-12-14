# Metadata-only comp CLI

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108, #187

Add `starboard comps check [--screen ID]... [--json]`. The repeated selector is
validated and deduplicated before any provider or FIGMA_TOKEN construction.
Validate all selected Figma URLs, output paths and configured dimensions before
requesting metadata. Empty Figma selection succeeds without provider construction.
Read one remote version per selected provider file, report unpulled/stale targets
and exit 1 for findings, 0 when current and 2 for usage/provider errors. JSON
reports contain target identity, PNG path and recorded/current versions, never
URLs, credentials or image bytes. Missing local PNG/cache must not cause a render,
download or cache access. Existing project/base loading behavior stays consistent
with other CLI commands; no claim is made that an uncached extended base needs no
network access.

Keep public Run unchanged. A private per-invocation service factory supports real
recorded HTTP tests without global mutable transports or user endpoint overrides.
The next focused layer adds `comps pull` and reuses the same complete preflight.
The upstream module repair #187 is accepted. The authored website command
summary must match the complete public synopsis; the Go documentation gate
checks this alongside the normal CLI reference before any push.
