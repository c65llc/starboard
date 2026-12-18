# State references verification

Layer 5 of [motion, interactions and Play](../specs/2026-12-17-motion-and-play.md):
`~state` on flow references, the walk-through drawing that state, and
`state-unknown` for a state the screen does not declare.

## Automated checks

- `make ci`: the reference pattern with and without a region and a state,
  and its copies in the web app and the VS Code extension; the model's
  `state` on flow steps and walk-through steps; the walk-through drawing the
  named state, the first state when none is named, and the first state for
  an undeclared one; `state-unknown` on a flow reference, and silent for an
  unknown screen, which `ref-unresolved` reports.
- `make browser-web-test`: the web app's reference finder returns the state.

## Not verified

- The web app's walk-through view in a browser: it shows the SVG core
  sends, so no web code changed beyond the types. Checked by the core test
  only.
- VS Code hover and go-to-definition on a reference with a `~state`: the
  extension uses the copied pattern, whose copy test passes, but the
  editor was not driven by hand.
