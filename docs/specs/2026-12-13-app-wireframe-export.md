# Export screen and widget wireframes from the app

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #134

## UI design pass

The flow is Screens or a widget definition → File → Export Wireframe SVG… →
a saved SVG. Reuse the existing shared File menu through Starboard's adapter;
add no new toolbar, style or shortcut. The screen export uses the form factor
currently shown. Widget exports use the full shared definition, including an
inherited read-only definition. Outside those documents, or when the selected
document/form factor no longer exists, disable the command.

## Behavior

Use core.render for screens and core.renderWidget for widgets, with the current
wireframe theme. Export the exact renderer output with image/svg+xml MIME and a
safe suggested filename. Export is separate from project writes and undo history;
view-only projects can export. Browser downloads, the desktop save dialog and
the VS Code extension's save dialog must use their appropriate host boundary.
Cancellation is not an error. A render/save failure names the failed operation
and next step. Never start an export/save from a late response after the project,
source files, target, form factor or theme changed, or replace a newer notice.

## Delivery and verification

First add a pure typed target/render boundary with consumer tests. Then integrate
the host save boundaries and menu controller in focused independently passing
layers. Add browser menu-to-download tests for screen/form-factor and widget SVGs,
keyboard access, no project writes, errors and stale responses. Record the native
dialog checks that were not run. Do not close #134 until all six named CLI command
groups in that issue are delivered and their acceptance is verified.
