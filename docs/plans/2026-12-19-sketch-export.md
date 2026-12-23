# Sketch screen export plan

- **Related:** #119
- **Spec:** [Portable Sketch screen document export](../specs/2026-12-19-sketch-export.md)

1. Implement the original portable ZIP writer for pages, frames, fixed geometry, region metadata, rectangles and editable text. Verify deterministic identities and all archive entries against the pinned schemas.
2. Project Starboard scenes from existing rendered documents, including group geometry, widget symbols, authored list items and source identity; test against all examples. Preserve geometry and report modern Stack features pending editor validation.
3. Integrate optional library references and CLI/MCP export. Test the current free `sketchtool` to inspect, migrate and export frames at the rendered size. Record editor-dependent criteria as pending.
