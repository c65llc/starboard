# Interaction quality rules verification

Layer 3 of [motion, interactions and Play](../specs/2026-12-17-motion-and-play.md):
`state-unreachable`, `trigger-platform-mismatch`,
`gesture-without-alternative` and `after-without-pause`, all quality rules
that default to `warn`.

## Automated checks

- `make ci`: each rule's cases (states set on the screen, opened from
  another screen, or by nothing; touch-only, desktop-only and web screens,
  with and without a `platformNote`; alternatives by entry, by link and per
  layout; advancing content with and without a pause), each rule page's
  example and fix, the config schema's quality-rule list, and both example
  projects still clean under `--strict`.

## Not verified

- Touch and pointer are read from the built-in form factor names only
  (`phone`, `tablet`, `watch`; `desktop`). A project's own form factor
  names are never reported.
