# SVG export controller verification

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #134

The consumer suite failed first because the controller did not exist. Its 18
focused cases then passed. Complete web lint and typechecking passed. Each
controller owns its own request sequence, reactive snapshot subscription and
notice revision; no request state is shared between controller instances.

Tests cover exact captured screen/form-factor/theme arguments and original SVG
bytes, widgets, changes to the project/source/target/form factor/theme, a missing
document, changing away and back, out-of-order completion, busy-state ownership,
a newer notice whose text returns to its earlier value, cancellation, original
renderer/save failure details, superseded errors, late save completion, absent
selections, independent controllers and idempotent disposal. Save starts only
while its rendering request still owns the current snapshot. An already started
native dialog is not claimed to be cancellable when the snapshot later changes;
its late completion is discarded without replacing a newer notice.

The snapshot reader must synchronously read every relevant reactive app signal,
including project/read, files, document, route, form factor and theme. The app
integration and rendered acceptance must verify that wiring; these tests prove
the controller boundary using reactive snapshots and a fake canonical core with
the actual render/save helpers. The inherited browser save boundary has separate
DOM/Blob tests. Export never uses the project's write/history port.

Not verified here: a visible File menu command, actual browser downloads,
VS Code save dialogs, interactive native dialogs, current-view snapshot wiring,
keyboard/CSP/axe acceptance or Corten. Full local gates, current-head Codex review
and all CI jobs remain required before publication/merge. #134 remains open for
all six command groups. No new dependency or shared shell change.
