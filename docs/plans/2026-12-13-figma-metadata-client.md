# Figma metadata transport delivery

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #108

1. Add failing fake-server tests for authenticated metadata, opaque versions,
   invalid sources/credentials, expired tokens, 429, redirects and bounded bodies.
2. Implement the isolated infrastructure client without new dependencies, keeping
   the offline parser free of HTTP imports and preserving caller cancellation.
3. Add cause/redaction and malformed-payload cases; run coverage, the full local
   gate and relevant workspace/site builds before publishing this focused layer.
4. Require exact-head clean Codex review and every current CI job before merge.
   This layer is part of #108 and cannot close its full acceptance criteria.
