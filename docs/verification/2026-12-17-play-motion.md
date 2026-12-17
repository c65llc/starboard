# Play motion verification

Layer 8 of [motion, interactions and Play](../specs/2026-12-17-motion-and-play.md):
`core.PlayMotion` and the app API's `playMotion`, which give Play the
linked design system's transition tokens resolved for a theme, the
`design.transitions` defaults, and whether a reduced motion mode exists.

## Automated checks

- `make ci`: transition tokens resolve from Airframe's contract shape
  (seconds and milliseconds, an optional delay, a four-number timing
  function with x inside 0 to 1), per mode, so `motion: reduced` picks the
  reduced value; malformed tokens are left out with a reason; a project
  with no design system, or no readable contract, has nothing to animate.
  The wasm bridge passes the theme through and refuses unknown fields.
- `make browser-web-test`: `playMotion` through the real worker; the VS
  Code proxy sends the theme only when there is one, and the panel's
  message check accepts `playMotion` with an optional theme only.

## Not verified

- Against a contract built by a released Airframe v0.27.0: the fixtures
  copy Airframe's `testdata/composites` output shape, read on 2026-12-17.
- Spring tokens: they are not in the JSON contract, so Play plays a
  spring's fallback Bézier, as the contract records it.
- Nothing calls `playMotion` yet: Play itself is the next layer.
