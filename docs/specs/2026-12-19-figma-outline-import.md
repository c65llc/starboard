# Figma selection outline import

- **Related:** #109, #107, #106
- **Status:** Implementation layers

The suite plugin exports a selection as `{"format":"uijig.starboard.outline",
"version":1,"root":{...}}`. The selected frame contains a tree of plain
Figma nodes, with local node ID, layer name/type, text, auto-layout direction,
wrapping, item spacing, padding, alignment, position and bounds. The export can
include variable names by property as review evidence; it never includes a token,
URL credential or Figma API client. The native REST adapter projects the nodes
response to the same input contract before planning an import.

A screen frame drawn by Starboard carries `reference: "starboard:<screen>"`.
Each generated region carries `reference: "starboard:<screen>#<region>"` and
`authored`, a shallow copy of the original region's canonical writable fields.
Children appear as separate nodes, and the same source region name must be encoded
in `authored.region`. List item and navigation structures may carry their own
canonical metadata because their drawings are static projections. Unknown layers
have neither field. Imported JSON is bounded, versioned and validated before use.
The parser preserves numeric/source-field spellings in authored metadata so the
core preview can reject unsupported fields without silently coercing them.

The planner maps unmarked frames and groups to structural containers, text to
text regions, and non-auto-layout frames to freeform layouts when position is
available. New regions receive deterministic unique kebab-case names and
`status: proposed`. Guesses, unsupported and skipped nodes are named in the plan.
Known regions reuse their authored names/kinds and layout intent. The complete
proposal is applied through core's existing previewed edit to the selected screen
or form-factor override, so target registry, widget and transition references are
checked before write. No unapproved change to a registry or Figma file occurs.

The transport retains current [Figma layout](https://developers.figma.com/docs/plugins/api/properties/nodes-layoutmode/),
[alignment](https://developers.figma.com/docs/plugins/api/properties/nodes-primaryaxisalignitems/),
[grid columns](https://developers.figma.com/docs/plugins/api/properties/nodes-gridcolumncount/)
and [node properties](https://developers.figma.com/docs/plugins/api/FrameNode/)
that may require a review finding instead of an exact Starboard layout. In
particular, negative item spacing, even/around distribution and native reactions
remain visible to the planner. Limits are 16 MiB, 10,000 nodes and 64 tree levels.
