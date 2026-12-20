# Figma outline implementation plan

- **Related:** #109
- **Spec:** [Figma selection outline](../specs/2026-12-19-figma-outline-import.md)

1. Define and validate the bounded versioned selection transport, including
   known Starboard-authored markers and shallow source properties.
2. Plan inferred layouts, report proposed/unsupported nodes, preserve known
   names and canonical authored fields, and prove hand-made fixture validity.
3. Feed proposals to the existing preview/edit path; expose offline CLI and
   MCP, then add the version-pinned native REST projection and fake-server tests.
4. Verify the real plugin selection export and round trip against #107's
   drawing adapter. Record all skipped or inferred source properties.
