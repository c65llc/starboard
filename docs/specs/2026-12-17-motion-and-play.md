# Motion, interactions and Play

- **Status:** Live; delivery in progress (#267)
- **Date:** 2026-12-17
- **Related:** c65llc/airframe#183 (shared spec and decisions D1–D8), c65llc/gantry#175

Starboard's part of the suite's motion work: screens say which states they
have, what happens on tap, swipe, hover or after a delay, which state or
screen that leads to, and which Airframe `transition` token carries it. Play
turns the wireframes into a clickable prototype. The shared spec, with its
reasons and the decisions Don took on 2026-12-17, is airframe#183; this page
records how Starboard builds it and the calls made on the way.

## Delivery

One PR per layer, each merged before the next:

1. Checked `states`, `in:` on regions, `state-unknown`; wireframes draw the first state.
2. `on:` triggers and actions on regions and nav items; `state-unreachable`, `action-target-unknown`, `trigger-platform-mismatch`, `gesture-without-alternative`, the `after:` loop warning; `on:` links join the app map.
3. `transition:` token refs and `design.transitions` defaults per presentation; `transition-token-missing`.
4. `@screen~state` refs in flows; the walk-through opens in that state.
5. One catalog wireframe per state; a state picker in the web and desktop apps; MCP and `core.Edit` coverage of every new field.
6. Play in the web and desktop apps, with a reduced-motion toggle.
7. Docs and a Motion / Play section on the site.

Clip capture for Gantry follows Gantry's evidence work (gantry#175).

## Design calls

These follow the shared spec where it is explicit; where it is not, the
call is recorded here.

- **State names are checked.** A state is lowercase letters, digits and
  hyphens, listed once, so `@screen~state` can spell it. A free-text state
  such as `read only` is now `schema-invalid`.
- **The first state is the initial one.** The wireframe, the catalog's first
  drawing and Play open a screen in its first state; `state-unreachable`
  does not ask for an action that sets it.
- **`in` is not allowed inside a widget.** A widget belongs to no screen, so
  its regions cannot name a screen's states; the instance carries `in`.
- **Hidden regions keep their paths.** A drawing in one state leaves the
  hidden regions out, but the editor's boxes stay keyed by the paths in
  `screens.yaml`, with the hidden ones not shown.
- **No Airframe release is needed to build this.** Starboard reads the
  version 1 token contract, which already carries `transition` tokens, fully
  resolved, with their `motion:reduced` mode. A design system needs Airframe
  v0.27.0 to write them. Springs are not in the JSON contract, so Play plays
  a spring token's fallback bezier.
