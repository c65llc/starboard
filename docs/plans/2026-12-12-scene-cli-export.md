# CLI scene export delivery

- **Status:** Active
- **Date:** 2026-12-12
- **Related:** #106
- **Spec:** ../specs/2026-12-12-scene-cli-export.md

1. Capture failing consumer tests for deterministic stdout, filters, widgets,
   output confinement and refusal without writes.
2. Reuse core scene APIs with the loaded project's host files; keep filesystem
   writes behind the existing confined atomic writer. Add CLI/reference docs.
3. Run focused and full Go/build/web/site checks, exact-head Codex and all CI.
   Keep this layer separate from read-only MCP exposure.
