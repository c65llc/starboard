# Figma comp infrastructure adapter

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

Compose the existing authenticated API client and anonymous bounded PNG downloader
behind the application's version, geometry and rendering interfaces. Read
FIGMA_TOKEN only at this OS boundary. The adapter has no cache or filesystem writes.
Deduplicate/batch through the existing API client, download each unique reference,
and derive actual pixel dimensions from validated PNG bytes. Never substitute the
requested dimensions. Return no partial image batch on failure and preserve typed
provider causes without printing credentials, signed URLs or response bodies.
Trusted dependency composition supports recorded fake HTTP tests; the normal
constructor always uses the public-network-only downloader. No new dependency.
