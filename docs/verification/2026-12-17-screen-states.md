# Checked screen states verification

Layer 1 of [motion, interactions and Play](../specs/2026-12-17-motion-and-play.md):
`states` are checked, regions show only in the states their `in` lists, and
wireframes draw a screen's first state.

## Automated checks

- `make ci`: parse and schema tests for state names, duplicates, `in` and
  `in` inside a widget; `state-unknown` over default layouts, overrides and
  list items, and its rule page's example; `InState` pruning and path
  mapping; wireframes and editor boxes in the first state; the region's `in`
  in the model; `starboard fmt` keeping `in: [a]` on one line.
- `make browser-web-test`: the Go to TypeScript key drift test with the new
  optional `in`.

## Not verified

- No app UI shows or edits `in` yet; the state picker is layer 5.
- The generated catalog still draws one wireframe per screen (the first
  state), until layer 5.
