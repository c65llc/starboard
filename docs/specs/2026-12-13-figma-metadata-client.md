# Figma metadata transport

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

The infrastructure client reads GET /v1/files/:key/meta on the fixed HTTPS
api.figma.com origin. It derives keys only through the offline frame parser,
accepts an environment-provided credential from its caller, and never follows
redirects. Metadata returns only the opaque file version; no remote user data is
needed. Each request has caller cancellation, a 30-second ceiling and a 1 MiB
response bound. Unknown JSON metadata is allowed; missing/invalid versions fail.

Errors retain their cause for programmatic inspection and present sanitized,
actionable messages. Response bodies and redirect locations never enter errors.
Expired/missing credentials, missing files and 429 receive explicit next steps;
Retry-After seconds are exposed without automatic retries. Tests use a recorded
fake server through an injected transport, exercising actual HTTP boundaries.
Image rendering, caching, local writes and CLI wiring follow separately.
