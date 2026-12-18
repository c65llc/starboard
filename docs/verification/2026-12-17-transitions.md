# Transitions verification

Layer 4 of [motion, interactions and Play](../specs/2026-12-17-motion-and-play.md):
`transition:` token refs on regions, nav items and `on` entries,
`design.transitions` defaults per presentation, and
`transition-token-missing`.

## Automated checks

- `make ci`: parsing `@token:<name>` and refusing other forms; the config's
  `design.transitions` and its unknown presentations; the rule over
  regions, nav items, `on` entries, a widget's entries reported once, and
  defaults in `starboard.yaml`, for missing, non-transition and typeless
  tokens, and silent with no design system; its rule page's example
  against a hand-written version 1 contract; the model's `transition`.

## Not verified

- Against a contract written by a real Airframe v0.27.0 build: the fixtures
  copy the shape of Airframe's `testdata/composites` output.
