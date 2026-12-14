# Widget lifecycle verification

- **Status:** Preview, creation and removal local gates passed; remote removal acceptance pending
- **Date:** 2026-12-13
- **Related:** #197

Actual Corten f189a1f opened in the production Starboard bundle at 76a753a:
outline-row preview and shared definition metadata were present, with zero runtime
or generated-stale errors. No New/Create widget or Delete/Remove definition control
was available. The read-only reproduction wrote no project files; capture inspected.

Creation acceptance is recorded below. Safe removal and Corten native runtime
propagation remain unverified; the full lifecycle is not complete.

## Native preview prerequisite

The initial creation UI passed the two original cases in Chromium/WebKit and
70 focused dialog/history unit tests. Actual Corten preview/create/save/reopen
preserved every other file in a disposable snapshot; captures were inspected.
These creation changes are archived, not shipped in the first layer.

Source inspection then found that native renderWidget ignores proposed page
files. A real VS Code panel test failed first with “core has no call
previewWidget”; all preceding existing panel tests passed. A native protocol
unit case also failed on the missing call. The partial full browser run was
stopped through only its verified owned resource gate to fix this demonstrated
capability gap. It is not counted as a passing full gate.

The isolated read-only preview prerequisite now passes full `make ci`, production
workspace lint/builds and 1,017 units (43 core, 918 app, 56 extension), all 515
functional browser tests and eight isolated performance tests, plus all 47 native
VS Code cases across eight suites. Existing 18 functional and six performance
capability skips are unchanged. The actual panel proves forged page files are
ignored, the unsaved candidate renders, disk/buffers remain unchanged and even a
write of the exact candidate is refused. Native theme tests compare the same
candidate through base, dark and dark/compact contexts against core's SVG, verify
that each context changes the fixture, and keep all workspace bytes unchanged.

The new protocol rejects malformed files, operations, empty/nonstring widget IDs
and invalid themes. The exact method whitelist gained only previewWidget; all
unknown-function refusals remain. Original core/rendering errors are preserved.
No deadlines, dependencies, capability skips or production write permissions were
changed. This first layer does not expose the creation/removal UI or claim new
Corten native widget propagation. Those follow in the remaining layers.

## Browser authoring adapter proof

A read-only probe, loaded only by the existing browser automation hook and limited
to disposable memory projects, exercises the actual browser AuthoringCore and
WASM worker. Chromium and WebKit each pass unsaved shared-label preview through
base, dark and dark/compact contexts; the rendered colors differ and every host
file stays unchanged. Two additional units refuse a real-folder host before the
facade is reached and verify no memory-host writer is called. Workspace lint and
the full production build pass. The native implementation remains byte-identical
to its full 47-case acceptance source; only this browser test hook was extended.

Security review of the changed TypeScript found no P0/P1 issues. The standards
linter reports 10 passes, a pre-existing CI path-scoping warning, and its root-only
test-directory detector failure: actual tests are Go *_test.go files and nested
web unit/browser/native suites. No placeholder directory or suppressed check was
added to conceal that detector limitation. The existing per-package Go 95% gate
passes (98.4% overall; unchanged core 99.1%). No JavaScript line-coverage percentage
is claimed. Broader lifecycle/UI/runtime completion remains unverified.

## Creation layer

Production source c680d8e628c86019549bda48f1e30e59fd6b889a passes full `make ci`,
workspace lint, complete production builds and the complete browser/native gate:
1,028 units (43 core, 928 app, 57 extension), 525 functional browser cases, eight
isolated performance cases and 48 native cases across eight suites. The existing
18 functional and six performance capability skips remain unchanged.

The actual native dialog is driven through bounded, fixed integration-only control
actions behind STARBOARD_PANEL_TEST: its preview contains Unicode draft text but
changes no disk/buffer bytes, Cancel writes nothing, Create saves the definition,
and exact Undo/Redo restores both document versions. This is real dialog-handler
and native-proxy coverage, not physical keyboard or full assistive-technology QA.
Malformed action names and missing, nonstring or oversized fields are refused.

Failing-first UI tests require the shared native-safe preview facade and preserve
a draft on same-project reload while discarding the old preview. Project switches
close old dialogs and late responses cannot navigate or lock new controls. Existing
validation, original causes, environment context and owned-write Escape protection
remain covered. Browser scenarios create the first definition, refuse inherited
shadowing, place instances, edit shared text, save/reopen and restore history.
The inherited case exposed warning-text contrast of 4.28:1 in WebKit; selecting the
existing Airframe warning-text token repairs it without weakening axe assertions.

The final production browser bundle opens actual Corten f189a1f719f6e0cdae590c66370306e53aa6b68c
sources in a disposable memory project, previews dogfood-note without writes,
creates it and saves/reopens its Unicode title. Only docs/flows/screens.yaml changes
in memory; every other file, platform layout, runtime contract and imported Amicus
foundation stays byte-identical. Runtime errors are zero and both captures were
inspected. No real Corten source or document was written. This does not establish
new native component implementations, runtime propagation, safe removal, complete
parameter controls or the broader environment matrix. The design pass stays open.

## Empty-registry creation review repair

A public history regression failed first: undoing first-widget creation with no
screens returned to the deleted widget route. Creation now records its actual
origin route independently of selection; an empty Screens origin discards stale
widget selection. Undo returns to Screens and Redo opens the restored definition.
Actual Chromium/WebKit scenarios cover both a fully empty registry and a widget
selection in a screenless registry. Definition inspection from a no-canvas library
remains a separate reachability gap for the removal layer.

After preserving the automatically rebased parent, source
1a614892750c1202e4dc1c311396b807d5f46f1d passes full make ci, workspace lint and
production builds, 1,033 units (43 core, 933 app, 57 extension), 527 functional
browser cases, eight isolated performance cases and 48 native cases. Existing
capability skips, assertions and deadlines remain unchanged. All app/core/extension
TypeScript and GUI test trees are byte-identical to the preceding tested repair;
the complete gate also validates accepted main's newer Go/WASM and tool inputs.

Actual Corten f189a1f719f6e0cdae590c66370306e53aa6b68c preview/create/save/reopen
was repeated with this production bundle: only its registry changed in disposable
memory, every other file stayed identical, runtime errors were zero, and both new
captures were inspected. No real project file was written. Safe removal, complete
parameter controls and new Corten native component propagation remain unverified.


## Safe removal layer

Production source 782a3f02943b67869c9b0c0a9db9a2c0f112ec8d passes complete
make ci, workspace lint and production builds, 1,044 units (43 core, 943 app,
58 extension), 537 functional browser cases, eight isolated performance cases
and 49 native VS Code cases across eight suites. Existing 18 functional and six
performance capability skips remain unchanged. Existing assertions, timeouts, retries, capability skips and fixtures were
preserved. No dependencies, CI jobs or generated sources were added.

Failing-first regressions cover source-preserving reference checks across shared
screens, platform layouts, nested children/list items and other definitions;
inherited definitions name their base and refuse deletion. Confirmation defaults
to Cancel, Escape restores focus, and stale validation/save responses cannot
replace a newer project or route. Definitions remain inspectable without a canvas;
primitive placement still requires one. Independent before/after routes keep
last-definition Undo/Redo valid even in a screenless registry.

Actual native dialog handlers prove Cancel writes nothing, removal saves through
the existing validated edit boundary and exact Undo/Redo restores full file maps.
The shared core preserves a canonical empty widgets mapping after deleting the
last definition. The new test expectation records that existing behavior and also
undoes both removal and creation to restore the original absent mapping exactly.
No existing fixture or production core behavior was changed for this expectation.

The final production bundle opens actual Corten f189a1f in disposable memory,
previews and creates a Unicode definition, saves/reopens it, cancels then confirms
removal, verifies exact Undo/Redo and reopens the removal. Removing outline-row is
refused with outline.editor named as its owner. Every unrelated file, platform
layout, native contract and Amicus foundation stays byte-identical; only the
registry changes in memory. Runtime errors are zero. All three captures were
visually inspected, and the actual refusal dialog passes the full existing WCAG
axe tag set. The supplemental harness first required an explicit browser context
for axe; correcting that harness API use changed no product code or assertions.
No Corten project file or user document was written.

Changed-file security checks and manual review found no P0/P1 issue. The exact
pinned standards audit reports nine passes, two existing warnings (CI path scoping
and unchecked Go results), and a documentation-link failure covering 297 existing
relative links. This feature does not repair that repository-wide backlog or claim
an entirely clean standards audit. The existing Go coverage gate passes; no new
JavaScript line-coverage percentage is claimed.

Not verified: fresh Corten macOS/Android runtime propagation from definition
metadata, complete parameter/property controls, the full platform/environment
matrix, assistive-technology sessions or physical-keyboard/native-save-panel QA.
The design pass and broader authoring issues remain open. This final evidence-only
follow-up still requires fresh exact-head automated review and every remote CI job
before protected merge.


## Accepted creation/export parent integration

After #205 and #201 merged, append-only source
279bdc2aba5b1a95ac488122c95bd668ed5c06e7 passes the complete local gate again:
make ci, workspace lint/production builds, 1,052 units (43 core, 951 app,
58 extension), 537 functional browser cases, eight isolated performance cases
and all 49 native cases across eight suites. Existing capability skips and all
assertions/default deadlines remain unchanged. Each of the nine incoming conflict
files was byte-identical to the tested creation parent 3005a61; resolving them
preserved the tested removal superset while inheriting accepted main's newer Go
transport and SVG export boundary.

Actual Corten 6c93b7cb7cf49602ed7566352fd129c51d141509 was opened again in this
production bundle. The complete preview/create/reopen, removal cancellation and
confirmation, exact Undo/Redo, removal reopen and named outline-row reference
refusal pass with zero runtime errors. Every unrelated source file is preserved
in disposable memory, and the actual refusal passes the full existing WCAG axe
tag set. All three new captures were inspected. No Corten project or user document
was written, and no fresh Corten native propagation is claimed. This evidence-only
follow-up still requires fresh exact-head review and all remote CI before merge.
