# State wireframes verification

Layer 6 of [motion, interactions and Play](../specs/2026-12-17-motion-and-play.md):
one catalog wireframe per state, `starboard render --state`, the MCP
`starboard_render` tool's `state`, and the app API's state on `render`,
`renderLayout` and `renderMany`.

## Automated checks

- `make ci`: generate writes `<id>~<state>.<ff>.svg` for every state but
  the first of a screen whose regions use `in`, lists them in screens.md
  and owns them; a screen whose states change nothing keeps its single
  wireframe. The renderer draws a named state, falls back to the first for
  an undeclared one, names the state in the title, and keeps the screen's
  own paths in the boxes. Core refuses an undeclared state with
  `ErrUnknownState`; `RenderMany` reports it per request. The CLI's
  `--state` and its errors; the MCP tool's `state` and its error text.
  `set` writes `states`, `in` and `on`, formatted and lint-clean.
- The wasm bridge builds with the new `state` arguments.

## Not verified

- The web and desktop apps do not send `state` yet: the state picker is
  the next layer. The bridge arguments are covered by the Go build only.
- The generated wireframes of the examples are unchanged because no
  example screen uses `in` yet.
