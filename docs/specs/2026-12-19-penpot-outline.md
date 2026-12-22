# Penpot board outline import

- **Related:** #115, #113, #109
- **Contract:** [Penpot 2.20.0 protocol](2026-12-12-penpot.md#shape-tree-and-revision)

Decode ordinary JSON from a saved or fetched `get-file` response, scoped to the
explicit file, page and board UUID. Retain the file's `revn`, selected board and
its ordered descendants. Treat provider IDs as opaque UUIDs independent of
Figma node IDs. Derive relationships from the persisted `shapes` arrays and
verify each child's `parentId`. Reject duplicate IDs, missing children, cycles,
invalid geometry and oversized or unsupported selected layouts. Incomplete or
ambiguous trees cannot produce a partial proposal.

The decoded native shape record retains bounds, name/type, flex direction and
wrap, row and column gaps, independent padding, main/cross alignment, grid
tracks/cells, visibility, native component identity and applicable persisted
plugin metadata. For a non-layout parent, absolute placement is derived from
parent-relative bounds. A later shared outline projector maps supported native
layout into Starboard containers and reconstructs exact authored data only for
validated suite plugin markers. Unknown or unverified designer-created shapes
use shared outline heuristics and proposed statuses. Unsupported layout features
must remain named findings rather than silently changing the intended layout.

Input decoding is pure and credential-free. The later RPC client requests
ordinary JSON from the configured instance origin and uses `PENPOT_TOKEN` at
runtime. The later import integration goes through the existing previewed
`core.Edit` path. No live write or design modification is part of this parser.
