# State picker verification

Layer 7 of [motion, interactions and Play](../specs/2026-12-17-motion-and-play.md):
the screen editor's **State** menu in the web, desktop and VS Code apps, and
the model's `states` on every screen.

## Automated checks

- `make ci`: the model sends `states`, always, as declared.
- `make browser-web-test`: the client sends `state` on `render` and
  `renderLayout` through the real worker, which draws a state and refuses
  an undeclared one; the VS Code proxy sends it last with `null` for a
  missing theme, and the panel's message check accepts kebab-case states of
  up to 64 characters and refuses anything else; the canvas redraws when
  the state changes and names it in the image's alt text; `stateOf` falls
  back to the first state for another screen or a state no longer declared.
- Playwright (chromium, local): the State menu lists the travel app's
  timeline states with the first marked, choosing one redraws the
  wireframe, and a screen with no states shows no menu. The screens,
  studio screens and canvas specs pass with the menu in place.

## Not verified

- WebKit and Firefox e2e lanes were not run locally; CI runs them.
- The VS Code panel's dispatch of the new arguments to core is covered by
  the type check and the message tests, not by driving VS Code.
- The desktop app was not launched: it serves the same web app, so the
  chromium run covers its layout in the studio window class only through
  the existing studio e2e specs.
