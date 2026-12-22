# Penpot outline input verification

- **Related:** #115
- **Status:** Native RPC file decoder

The failing-first decoder tests open the actual saved Penpot 2.20.0 `get-file`
fixture from `docs/specs/fixtures/penpot-2.20.0/get-file-after-plugin.json`,
then select its known flex and grid boards by the file/page/board UUIDs.
They retain revision 2, flex direction, wrap, separate gap and four paddings,
float geometry, grid tracks and cells, persisted plugin scene metadata,
component identity and the child rectangle's `appliedTokens.fill` binding.
A synthetic variant of that saved file additionally exercises an assigned grid
cell child and verifies that the native order and relationship survive.

Negative tests reject repeated or missing shape IDs, conflicting parentage,
wrong file or page, missing revision, invalid bounds and layout, malformed or
ambiguous plugin metadata, incorrect grid cell placement, oversized/deep trees
and duplicate JSON members. A bounded JSON preflight rejects duplicate and case-folded typed members before
the standard decoder runs, preserving compatibility with the repository’s
`nojsonv2` production WASM configuration. Unrelated provider fields remain
forward-compatible. Tests use
no token or network request. The focused Penpot race suite has 100% statement
coverage; Go vet and changed-line static analysis pass.

The pure decoder does not construct or save a Starboard screen. Real RPC
fetch, shared projection, authored marker recovery, previewed mutation and live
round-trip verification remain subsequent work for #115.

Automated review reproduced a typed-field error in an unrelated board or page
that previously blocked a valid selected board. The failing-first fixture
corrupts both an unselected board's width and another page's object inventory.
The decoder now keeps pages and shapes as raw JSON until the selected page
and ordered descendants are traversed. Global UTF-8, syntax, duplicate-member
and nesting limits still apply; the selected page, board and every descendant
retain strict typed-field validation. All Penpot race tests pass at 100%
statement coverage.
