# Fair browser admission verification

**Reset-observation correction:** the first Starboard integration run passed
22 controls and failed the older-waiter case when a finishing peer reset its
observation. A deterministic new regression reproduces that ECONNRESET failure.
The API now preserves the older registration for the next ordinary admission
check and reports the original cause, rather than terminating the waiting job or
evicting a live owner. All 21 foundation process controls pass with 99.42% line,
83.95% branch and 100% function coverage (unchanged 95% line floor). Previous
full build/web receipts below precede this correction. Go/module and compiled
web product source is byte-identical to that tested source; only the two queue
files, their manifest entries and this record changed. Fresh focused manifest
checks, the local gate and current-head CI/review are required before merge.

- **Related:** #171
- **Status:** Queue foundation; full gates and platform CI pending

The real-process regression first reproduced a later contender overtaking an
older waiter. The strengthened probe delays both early bind attempts and passes
with integrated ordered admission. Integration is delivered in the next layer.

Queue foundation regressions exercise live identity order, normal/idempotent
cleanup, PID reuse with a wrong nonce, a temporarily unresponsive older peer,
probe cancellation, dead-process cleanup, registration errors and resource-port
collision replacement failure. A filesystem registration error failed first:
cleanup masked the original cause. The correction preserves that cause and
closes all created probes even if metadata cleanup itself fails.

The foundation does not change active gate admission. Native browser/performance
workloads, Windows/Linux behavior and synchronized Airframe/Gantry rollout remain
unverified for this new queue until their gates and CI run. No test retries,
capability skips, deadline changes, dependencies, lockfiles or CI edits were added.

On macOS, all 16 foundation/coordinator process tests pass. The pinned standards
audit reports 11 passed, one warning and zero failures. Its initial test-directory
failure was corrected by placing the actual queue regressions under
`tests/scripts/` and importing them from the existing gate suite. The remaining
warning names pre-existing path scoping in ci.yml/release-drafter.yml; neither is
modified. Changed-source security scan: zero P0 critical, zero P1 high and zero
P2 warnings across the queue module and its regression source. No dependency
manifest or lockfile changed, so no dependency-age exception was needed.

The first foundation CI run passed all 16 queue/process cases and Go jobs on all
three OSes, but the web unit suite rejected a stale shared-shell hash for the
changed coordinator test. The queued local web gate had no child and was stopped
before any test began so the known manifest failure could be corrected. Queue
module, regression source and coordinator test are now copied byte-for-byte into
isolated Starboard/Airframe/Gantry branches, with their three checksum entries
updated. Unrelated pre-existing shell/manifest differences were preserved. Fresh
full validation is required; the failed run is not reported as passing.

Malformed-peer hardening: an invalid JSON entry initially failed to name its
file. The reader now preserves its SyntaxError cause and identifies the exact
entry and owner/permission recovery. An unsupported-version control and the
malformed-input regression both prove invalid peers stay untouched. All 18
queue/process cases pass on the corrected source; the correction is mirrored
with its checksum entries across all three repositories.

A controlled peer-socket reset previously crashed a healthy waiter. The RPC
listener now reports the original socket cause while preserving the waiter's
place; the regression passes with all 19 queue/process cases. Node's built-in
coverage gate targets the actual queue module (a relative path from web/),
enforcing its 95% infrastructure line floor without adding dependencies. The
focused gate reports 99.35% lines, 81.58% branches and 100% functions. An initial
recursive-glob filter selected no files and is not treated as coverage proof.
Full validation at the next committed head remains pending. The admission module
is still unused by the active browser gate until the integration layer.

## Review correction: idle accepted probe cleanup

Airframe #256's automated review reproduced an idle accepted connection keeping
server.close pending. A new child-process regression first failed with the
original implementation. Probe cleanup now destroys only its own accepted
connections before closing its listener, including failed-registration and
resource-port-collision cleanup. All 20 queue/process controls pass; actual module
coverage is 99.39% lines, 83.54% branches and 100% functions, above the unchanged
95% line floor. The source and test are mirrored across all three tools. The
previous 19-case full receipts precede this correction. Fresh full validation and
review are required. The queued Starboard web gate was verified childless and
cancelled before tests began so its checkout could be updated; no live owner or
other job was interrupted.

## Final foundation checks after idle-peer correction

At 6b65d194caff3030e2df55f87645d95cbda237ca, the complete local Go/design gate
(`make ci`)
and full `make web-test` pass: CLI/WASM/workspace production builds, lint/types,
all 20 coordinator/queue controls and 977 units (43 core, 880 app, 54 extension). Actual queue
module coverage is 99.39% lines, 83.54% branches and 100% functions against the
unchanged 95% line floor. Main integration and unrelated shared-shell differences
are preserved. The final commit changes only this verification record.

These web targets build and run workspace units; they do not run this repository's
separate full browser or native editor suites. No new product runtime UI behavior
is claimed for this unused admission module. Fresh current-head CI and automated
review remain required; Windows queue-process coverage belongs to the approved
existing-job checks in the active-admission integration layer.

## Active-admission integration

The foundation at 6b65d194caff3030e2df55f87645d95cbda237ca passed the complete local
Go/design and web build/unit gates: 20 process controls and 977 units (43 core, 880 app, 54 extension).
Those results precede this active-admission change.

The integrated shared source passes all 23 process cases in the Gantry worktree
and disposable fixtures. Original-source controls reproduce later-waiter
overtaking, inherited-peer reset terminating the owner, and an idle resource
connection retaining a completed job. The approved CI change runs the actual
root web process command and 95% module line floor in existing OS jobs; its
governance regression fails first, then passes with the matching local target.
No new runner jobs, dependencies, deadlines, capability or baseline changes.

Fresh full local/build/browser/native checks and current-head CI/review remain
pending for this integration. Windows behavior is not yet claimed verified.
Fair order covers updated registrations; mixed legacy gates stay exclusive.

The first Starboard integration run passed 22 process cases and failed the
older-waiter control with read ECONNRESET as the older peer finished. That is a
real queue-observation race, not a retryable test failure. A deterministic
foundation regression now reproduces it and is being fixed in the API layer.
The existing FIFO assertion and timeout remain unchanged. Integration remains
under verification; no full pass is claimed for this intermediate commit.

## Current active-admission verification

Tested implementation: `50e62f7b00f1fab4814350bda0d47c073d87a692`.
The latest shared implementation passes all 24 real-process controls and four
CI governance controls. Actual queue coverage is 99.42% lines, 83.95% branches
and 100% functions; the infrastructure line floor remains 95%.

The owner explicitly approved Node lifecycle tests in the existing Linux,
Windows and macOS jobs and matching local Make targets for all three tools.
The integration applies that approval without adding runner jobs. Earlier
foundation statements excluding CI changes describe the inactive API layer.

`make web-e2e` passed with CLI/WASM and workspace production builds, lint/types,
977 units (43 core, 880 app, 54 extension), 509 functional browser tests and eight
isolated performance tests. The 18 functional and six performance capability
skips are unchanged. `make vscode-test` passed all 45 native macOS tests across
eight suites. These ran through the updated shared resource coordinator, without
bypassing its port or stopping another owner.

The complete Go/design gate remains blocked by the published Airframe v0.23.0
module archive: its Unicode fixture directory fails Go's module ZIP validation,
even when a downstream command pins v0.22.0. Airframe #263 is merged and validates
all 1,580 archive paths at its merged commit, but a new published version is
still required. No checksum policy was disabled and no unchanged failing gate
was retried. Current-head integration CI, Windows/Linux queue execution and
mixed-version rollout remain unverified. This layer must remain draft until the
upstream release repairs the full local gate and all required checks pass.

## Upstream packaging repair verified

After owner-approved Airframe v0.24.0 was tagged at b9edfeee3895, its real public
Go proxy download passed with checksum verification enabled. The previously
blocked full `make ci` now passes at 1f89bfc, including the ordinary pinned
Airframe v0.22.0 command. This retry followed the upstream fix; no checksum
workaround or local assertion changes were used. Current-head CI and automated
review remain required before merge.

## Newer-main integration verified

New main includes the structured scalar/typed parameter editor and CLI coverage
preparation changes. The only merge conflict was this repository's documentation
index; both sections were preserved. Reviewed history is retained with append-only
merges. Full `make ci` passes at foundation `b3fed08` and integration
`79a9da4504a7f7702ad99e328e06b08af552d028`.

The integration also passes fresh `make web-e2e` production builds/lint, 1,009
units (43 core, 912 app, 54 extension), 509 functional browser tests and eight
isolated performance tests, plus all 45 native macOS tests across eight suites.
The 18 functional and six performance capability skips remain unchanged.
Shared source still passes 24 process controls and four CI governance controls;
actual queue line coverage remains 99.42% against the unchanged 95% floor.
Final commits only record this evidence. Current-head CI and fresh automated
review are required after publishing the merged heads. Windows/Linux queue
execution and mixed-version rollout remain unverified locally.

## Figma metadata and parameter-control main integration

Main advanced with Figma comp metadata, native destination validation and typed
parameter controls. Append-only integration preserves those changes and both
conflicting documentation-index sections. Foundation f8c70e5bb476be6ce0ca09a46eff74eccc593e71
passes full `make ci` and `make web-test`, including production builds/lint and
1,015 units (43 core, 918 app, 54 extension). Queue coverage remains 99.42% lines
against the unchanged 95% floor.

Integration 76a753aa73417f81fd38354286fd54dee192e195 passes full `make ci`,
1,015 units, 515 functional browser tests, eight isolated performance tests and
all 45 native macOS tests across eight suites. Existing 18 functional/six
performance capability skips remain unchanged. The original browser driver was
interrupted, but its identified make child continued and finished with the full
passing functional/performance summaries; it was not restarted. The full local
gate wrapper stopped during that interruption and was resumed to a recorded zero
exit. Native verification ran separately afterwards and exited zero. No test
assertion, deadline, capability or production behavior was relaxed.

The final documentation commits preserve the tested source. Fresh exact-head
review and all remote CI remain required before protected merging.

## Merged-foundation integration

After #177 merged as 30471a16feb958b4604659fc95093a8fea34bbb1, append-only
integration 87e8314f442ab49da47968f297acd8d8368f0262 retains the complete active
admission implementation and all accepted-main work. Conflicts were the earlier
foundation records and two shared-shell hashes; actual script bytes match the
reviewed integration, so its recorded hashes remain correct.

This exact source passes full `make ci`, production web builds/lint, 1,015 units
(43 core, 918 app, 54 extension), 515 functional browser tests, eight isolated
performance tests, and all 45 native macOS tests across eight suites. Existing
18 functional/six performance capability skips are unchanged. No source assertion,
timeout, capability, dependency or runner job was changed. The final commit adds
only this evidence; fresh exact-head review and all CI remain required.
