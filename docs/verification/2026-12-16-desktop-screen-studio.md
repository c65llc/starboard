# Desktop Screen Studio verification

- **Status:** Live
- **Date:** 2026-12-16
- **Related:** [UI Jig issue 37](https://github.com/c65llc/ui-jig/issues/37)

The desktop browser-automation host opens the Travel App fixture and selects
the email field from the filtered Outline. The test changes its label without
leaving the field, previews the diff with Command-Shift-S and checks that the
source is still untouched. Command-S writes the latest draft and regenerates
the saved phone wireframe. Separate unit coverage checks source conflict
handling and preserving an accepted source edit when generation reports a
failure.
The layout controls explain why they pause while a property draft is open,
and resume after Save or Discard. The history test checks that a layout edit,
Undo, and a project command cannot overwrite the saved files behind a draft.

The App Map test fits the Travel App graph, zooms through the new slider and
uses the minimap's arrow keys to pan. It then opens the legend and accessible
link table. The flow tests check keyboard step navigation, diagram links and
an actionable source finding with an ordered fallback when rendering fails.

The desktop workspace tests use an in-memory project with the same
production core and UI. Native file writes and menu routing have their own
host tests. The PR records the exact browser, native and Go gate results.
A hands-on Windows or Linux window capture remains unverified.
