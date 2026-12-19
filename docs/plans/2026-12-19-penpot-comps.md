# Penpot-managed comps

- **Status:** Live
- **Related:** #114
- **Date:** 2026-12-19

The [compatibility spec](../specs/2026-12-12-penpot.md) records the local
Penpot 2.20.0 integration proof and separates metadata access from rendering.

1. Validate a copied workspace board link and configured provider origin as
   bounded offline data. Keep rejected URLs out of diagnostics.
2. Extend authored comp metadata, configuration and lint while retaining local
   paths and Figma compatibility. Protect all provider-managed PNGs from the
   screenshot workflow, including aliases.
3. Connect the provider through the comp refresh boundary. Read metadata and
   render pinned board dimensions with the verified local credential and
   session boundaries.
4. Exercise refusals, revision changes, missing boards and failed PNG validation
   against controlled fixtures. Run the local Docker integration, compare the
   committed file and freshness record, and verify offline lint and diff.
5. Publish guidance including the tested local configuration and the remaining
   hosted-service limitation.
