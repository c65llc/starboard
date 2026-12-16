# UIJIG desktop redesign

- **Status:** Live
- **Date:** 2026-12-16
- **Related:** [UIJIG #37](https://github.com/c65llc/ui-jig/issues/37)

Starboard, Gantry and Airframe share the desktop titlebar and workspace
bar while each window keeps its own file-backed project and view history.
The titlebar shows the open project's folder path beside the operating
system's window controls and Search or jump. Search opens in the current
app. Companion records can be included when the same checkout supplies
them, and existing project references can open a matching record. The workspace bar identifies the project,
persistence mode and current view. Its status shows validation results,
including checks that could not run. The inspector follows meaningful
selection and can be opened for Agent. Presentation mode gives the
workspace more room and can be exited with the same shortcut.

The Airframe app-design project defines the achromatic surfaces, text and
actions. Color identifies suite glyphs, focus on artifacts, semantic
status and user content. Existing browser and extension chrome can keep
their own host presentation.

Starboard puts Outline and Insert on the left, editable selection and
source links on the right, and preview controls next to the canvas.
Edits preview in memory and commit source and derived wireframes
together. A failed Mermaid preview shows a diagnostic and the ordered
steps. Walkthroughs highlight the addressed region and make step
navigation visible. The App Map initially fits the complete graph.
Gallery shows platform and status metadata alongside screen actions.

The suite search needs stable app, record and project identities. A
cross-app result should open the target record in its existing desktop
app and must require the same authorized project access as opening that
project directly. Keyboard search, presentation, pane controls and
navigation should be checked from a real disk-backed fixture.

Use Airframe to author and audit the chrome, Starboard to model the
shell and walkthrough, and Gantry to record decisions and actual
captures. Reuse the Greenhouse project for cross-app acceptance so its
existing screen, ruling and component links exercise the live suite.
