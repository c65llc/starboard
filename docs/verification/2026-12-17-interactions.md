# Interactions verification

Layer 2 of [motion, interactions and Play](../specs/2026-12-17-motion-and-play.md):
`on:` triggers and actions on regions and nav items.

## Automated checks

- `make ci`: parsing of every trigger form and action, the fields each
  action needs or refuses, `state` refused inside a widget, widget targets
  renamed per instance; `on` links as edges and `edge-unresolved` nodes;
  `state-unknown` for `set-state` and for the state a `navigate` or `open`
  opens; `action-target-unknown` per layout tree and its rule page's
  example; the model's `on` on regions and nav items; `starboard fmt`
  writing each entry on one line.
- `make browser-web-test`: the Go to TypeScript key drift test.

## Not verified

- No app UI shows or edits `on` yet, and nothing plays it; Play is layer 7.
