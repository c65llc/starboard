# Widget edit validation

- **Related:** #96
- **Scope:** Authoring save and dry-run transactions; definition navigation/forms follow separately.

Widget authoring now compares the canonical edit diagnostics with a fresh lint of the same queued source snapshot. Newly introduced errors refuse the whole transaction before app files, dirty state, history or extension write grants change. Existing errors remain editable and new warnings remain visible. Stale generated references remain visible for regeneration without preventing a valid primary source edit. Diagnostic identity includes rule and source identity; counts distinguish additional identical errors. For structural edits, real before/after models keep region identities stable across positional path changes. Navigation entries have no IDs, so their errors are counted within the owning region across label edits and reordering; additional errors and transfers to a different owner remain refused. Formatter-only line moves and changed contextual suggestions do not block a save.

The shared application helper is used by browser/desktop saves and canvas dry runs. The VS Code extension also applies it against its own authoritative read before registering an edit as writable. The app adapter delegates validated edits to that authoritative host, avoiding a second candidate-model request from an untrusted page. The low-level core transformation API and source-repair paths retain their existing semantics.

## Observed verification

- Regression tests first reproduced six invalid-write paths. The validation, state and proxy suites pass (74 tests), including unchanged bytes, existing-error repair, warning promotion, duplicate errors and a late response after another project opened.
- Real WASM regression coverage reproduced a false refusal when adding a valid widget changed the suggestions of an unrelated `widget-unknown` error. Matching source identity instead of message text fixes it.
- The complete gate exposed a pre-existing SourceEditor test teardown leak (#135): passive destruction ran after jsdom removed animation APIs. A deterministic destruction assertion failed first; awaiting Preact act during unmount now flushes cleanup. The source-editor and transaction suites pass together (76 tests).
- Workspace lint/typecheck passes. Strict TypeScript caught an erasable-syntax restriction and an inferred test operation type before integration; both were corrected.
- Real WASM regressions cover sibling insertion/removal/movement, cross-container moves, nameless list templates and structured subtree reordering. Anonymous templates retain their owning region and slot identity across unrelated property edits, so an error cannot transfer to a new list; a genuinely new invalid region at the same index is still refused.
- Real VS Code 1.105.0 panel suite: 18 passed. A structural repair exercises the complete extension-page state path and preserves an already dirty buffer until the native Save command. Cyclic and multi-root definitions are refused for edit/dry-run requests, and their raw canonical files have no write grant. Existing geometry, screen write/history and conflict tests still pass.

Malformed multi-root definitions also retain every source root in the partial model. Real-WASM regressions first reproduced both a valid root-count repair being refused and a different invalid root borrowing an omitted root's error. Preserving those roots fixes both directions without accepting newly invalid definitions.

Public Go regressions exposed a more serious source-index problem with malformed scalar array entries: compacted model paths could change a neighboring region or navigation item. Partial parsing now retains placeholder entries with their original line and diagnostics. Model paths, widget geometry and source edits stay aligned. Real-WASM cases cover both scalar and null repairs before existing errors. No private primitive kind is introduced.

Dogfooding Corten’s real, initially clean project exposed a valid shared label edit being refused only because three generated wireframes became stale. A real-WASM regression reproduces this case, permits the source edit and retains those diagnostics without changing the generated artifacts.

The full gate also exposed two drag budget scenarios missing the existing `@performance` tag. They now run in the single-worker performance lane with the original 100 ms assertion. No test is omitted; correctness and performance remain part of the complete gate. Native suites and timing-sensitive browser runs are executed sequentially on the local Mac.

## Not verified

This layer does not yet expose the widget definition form or demonstrate an end-user definition save/reopen flow. Cross-route history, inherited-widget presentation, Corten dogfood and native macOS/Android runtime propagation remain open. It does not add widget environment axes or change existing screen edit policy.

## Undo/drawing synchronization (#150)

After merging the refreshed parent, the full correctness run failed one WebKit
case at the second library drag after Undo (482 passed, one failed, 18 existing
capability skips; performance/native lanes did not run after failure). The trace
shows aria-busy=true immediately before pointerdown: observing saved host files
had not observed the asynchronous drawing. The stale-drawing guard correctly
refused the gesture. The test now awaits aria-busy clearing before the next drag,
preserving both cancellation and following Enter assertions. No production guard,
timeout, sleep, retry, skip or floor changes. Subsequent gate evidence is in the PR.

## Refusal/reread synchronization (#151)

The repaired full browser run passed 483 correctness and eight performance cases
with the 24 existing capability skips. The following native VS Code run failed
one existing refused-write test (17 passed, one failed): it tried its next edit
after the failure reply but before the separate reread completed, so generation
protection correctly discarded it. Move its existing refusal-notice assertion
before the next edit and scope it to fresh reports. The embed publishes that
notice only after reload resolves. Preserve dirty-buffer/disk and exact failure/
save assertions; no production guards, timeout, retry or skip changes.

## Picker focus handoff (#153)

The full coordinator-integration run at `117cbb1` failed the Chromium library
scrolling case: 482 correctness cases passed, one failed. Its retained trace
contains only two ArrowDown presses; the active element is the screen picker
button after its delayed refocus, so the driver broke out before scrolling.
The shared picker driver now awaits the existing focus-restoration completion
signal after navigation. Each library-arrow iteration requires a focused row
instead of silently breaking. The original >=3 px ring clearance and positive
scroll assertions remain unchanged. Targeted Chromium/WebKit and full/native
results must be recorded with the tested commit before publishing this update.

## Native profile path (#154)

At `b2c613c`, the two targeted picker-focus cases, full Go/build/unit gates,
483 correctness and eight performance cases passed. Native diagnostics passed
four cases, then the next suite failed before its tests: its checkout-relative
IPC socket exceeded macOS's 103-byte path limit (ENOTSOCK). This is failed native
evidence, not a successful full gate. Native profiles now use unique short OS
temporary directories, with diagnostic logs collected under test-results before
cleanup. New filesystem tests first failed for the absent helper, then passed for
deep checkout paths, uniqueness, log retention, cleanup and original-cause
reporting. All native suites must pass before this head is published.

The combined menu/driver integration exposed a type-check failure in the widget
validation fixture: StateCore now includes format/generate. The fixture explicitly
rejects those unrelated commands; workspace lint/type checks pass. A direct
focused Vitest invocation then stopped before tests because this fresh checkout
had not built the node export. The full workspace build must precede consumer
tests; the upcoming full gate includes it and the current-main paint foundation.

Current combined validation passed at 5ec73bfa0e110f17f122b2a026cf48d2e24a41fa:
full Go/race/coverage/lint/design/WASM gate, complete builds, 39 core + 863 app +
53 extension units, 487 browser correctness + eight serial performance cases
(24 existing capability skips), and all eight native suites (45 cases, 18 panel).
After #126 merged as c0f63da, inheriting main changed only the foundation
verification document. This evidence update is also documentation only; application,
core and test sources remain byte-identical to the tested commit. Current-head
automated review and the required CI Gate remain mandatory before merge.

Codex constraint-identity follow-up: the real-worker regression first failed
because a transaction fixing missing layout and removing required title resolved
as saved. Both diagnostics had schema-invalid at widgets.toolbar. Validation now
distinguishes their primary constraints, normalizing source locations and line
references and excluding recovery hints. Added tests also cover title-type versus
empty-title violations and unchanged guidance/root constraints. Targeted and full
combined gates are required before claiming this review finding resolved.

All 41 validation-file cases pass after the constraint fix. The required-field
regression's original failure was a saved result, not an assertion setup failure.
The companion title-type fixture was canonicalized with the real formatter to
remove an unrelated not-formatted diagnostic while keeping exact error-count and
rejection/no-write assertions. The combined foundation gate and fresh review
remain pending before resolution.


The constraint-identity correction and current author baseline passed at
b0cd5f641154fafa6589145c20bedc8b39c5cbdf on Node 24.18.0: full Go/race/
coverage/lint/design/WASM-vet gate, all CLI/WASM/workspace production builds,
39 core + 868 app + 53 extension units, 487 browser correctness + eight serial
performance cases (24 existing capability skips), 45 native VS Code cases across
all eight suites (18 panel cases), and 90 website browser cases. Complete native
profiles were retained for every suite. A delayed native exit completed normally;
no process was killed or test deadline changed.

The initial default-port invocation correctly refused occupied localhost:4173.
The passing browser/native/site invocation used the supported validated
STARBOARD_E2E_PORT=44173, retaining CI's reuse-existing-server refusal and leaving
the other preview server untouched. Earlier Node23/interrupted runs are not used
as passing Node24 evidence. Fresh exact-head Codex review, resolved threads and
every current cloud CI check remain required before merge.


## Parallel author evidence retained

## Distinct schema constraints at the same path

The current-head bot review found that exchanging a missing layout for a missing
title at the same widget path reused the previous error allowance. Two real-core
transaction regressions failed first in both directions. Schema error identity
now includes the violated constraint while normalizing source-path/line context
and repair hints. The third regression preserves editing when only that context
changes. All 39 focused cases and workspace lint/typecheck pass; the full gate
for this follow-up remains pending. The review thread stays open until verified.
