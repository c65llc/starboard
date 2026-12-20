# Portable Sketch screen document export

- **Related:** #119, #120, c65llc/airframe#167
- **Status:** Portable writer; editor verification pending

Follow the merged [suite Sketch document contract](https://github.com/c65llc/airframe/blob/main/docs/specs/2026-12-19-sketch.md). Each output uses an explicit project ID, a document identity scoped to the selected mode, and mode-independent UUIDv5 page, frame and layer identities. Geometry uses the renderer's resolved dimensions and parent-relative positions. Store the canonical source region reference and authored properties in each managed region's `userInfo`.

Emit portable format-146 documents with schema-valid page references, frames, fixed-geometry groups, shapes and editable text. Schema 146 does not describe modern Stack layout. Preserve its authored intent for round-trip and keep its native geometry until a real current-editor Stack fixture can establish the serialization. Validate all JSON entries against the pinned published schemas. Repeated generation must produce identical ZIP bytes. Confirm exported frame dimensions with the official free Sketch CLI. Interactive save/reopen, Stack inspection and library switching remain editor-dependent acceptance criteria.

Subsequent scene projection will map widgets to symbol masters and instances, attach linked library swatches when configured, preserve proposed-region styling, and expose the project export through the CLI and MCP. Unsupported features appear in the conversion report.
