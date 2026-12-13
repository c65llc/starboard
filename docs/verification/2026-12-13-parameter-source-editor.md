# Scalar-preserving parameter editor verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #143, #96, #81

Two layout-source regressions failed first because the source serializer did not
exist. They now pass with the existing 24 pure screen-logic cases; application
typecheck also passes. Explicit form-factor layout copies use valueSource, keeping
canonical scalar literals in regions, navigation, nested children/list items and
widget-set replacements. Models lacking metadata keep string fallback behavior.
Source metadata stays outside persisted mappings and inputs are unchanged.

The initial offline dependency setup lacked cached tarballs and did not establish
a test result. A frozen online install completed before the observed red/green
run. No dependency manifest or lockfile changed.

Not verified yet: real WASM round trips, structured property editing, parameter
Inspector controls, preview/save/reopen/reset, refusal without writes, browser
accessibility/CSP, native propagation or complete full gates. This is an internal
commit of the unfinished UI layer; the issue remains in progress.


The public model/state round trip now preserves shared definitions, creates and
resets an explicit screen override, and retains integer/boolean/text/float/date/
non-finite literals through a real parent API WASM build. The fixture is formatted
before its model is captured; widget source-line offsets are expected to move
when an override is inserted and are compared separately from serialized content.
An initial raw-fixture assertion failed on those offsets, not on scalar content.

Five source-valued screen cases first returned saved for invalid keys, nested/null
values, a non-mapping params value and removal of the required link. The existing
authoritative authoring guard now rejects new source-property errors atomically,
including host-side validation. All six parameter-layout cases pass. The combined
73-case diagnostic run had four legacy widget identity failures because copied
parent WASM artifacts predated merged partial-model repairs; they remain failures
until a fresh complete build and gate verifies current source. No assertion was
removed or weakened to address those artifact failures.

Structured Inspector arrays/maps now use source-valued YAML, preserving untouched
parameter literals. Two component regressions failed before implementation and
pass after it, alongside 39 existing logic/Inspector tests. Reset is local and a
cleared optional field removes it. Typecheck passes. The locked online install
and parent artifact setup are diagnostic preparation, not a claimed full build.
A fresh full gate and the dedicated controls/preview/browser/native acceptance
remain pending.


The first full-gate attempt passed the complete Go/race/coverage/build gate but
stopped at lint on 13 non-null assertions in the new tests. Explicit fixture/DOM
presence checks replace those assertions. Workspace lint and all three package
typechecks pass; all 88 focused logic, Inspector, source-property, parameter/state
and existing widget-validation cases pass against the fresh current WASM build.
This resolves the four copied-artifact failures without changing their assertions.
The complete browser/native/site gate remains pending on the corrected head.

The full gate at 3ab450c7bd32a8970d727ce99f30b8e6ae1e9fa8 passed
Go and workspace checks but failed the existing Override layout browser case on
Chromium and WebKit: copied ordinary identifiers acquired unnecessary quotes.
The new exact-output regression failed first, then passed after preserving safe
plain identifiers while quoting ambiguous string values. All 33 focused logic
and real-core layout tests and application typecheck pass. Existing browser
assertions are unchanged; this failure is not counted as a full-gate pass.

The current editor now inherits the validated widget-definition parent and the
URI-tag scalar repair. Merge resolution retains shared undo/navigation and
source-valued structured edits for both screen and widget targets. Workspace
lint passes. A fresh complete gate must verify the integrated head.

A further failing regression reproduced an inherited JavaScript constructor
property being mistaken for scalar metadata when the valid parameter name
constructor was absent from the metadata map. Own-property lookup restores the
promised string fallback. All 35 focused logic/real-core tests and complete
workspace lint pass. The prior full gate remains evidence for the preceding
source; fresh complete validation is required for this appended repair.
