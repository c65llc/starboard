# Figma comp contract verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #108

Registry, public model/edit/reopen and capture regressions failed before source
objects were supported. A schema consumer test then failed because the new
reference was not rooted at the document definitions; fixing the placement made
all focused Go cases pass. The property parser rejected the object before its
implementation and accepts valid mixed mappings afterward. Workspace typecheck
passes. No dependency, lockfile, generated artifact or CI configuration changed.

The contract preserves frame URL, committed PNG and opaque version through
parse, format and model/edit round trips. Offline consumers continue receiving
the normalized local path. Capture preserves managed PNGs and source metadata
while adding other form-factor declarations. Source-object fields and portable
PNG paths are validated at registry/property/schema boundaries.

Not verified in this layer: Figma URL identity validation, HTTP requests, tokens,
remote versions, image scaling, cache behavior, pull/check commands, Gantry
fixture-PNG fidelity acceptance, or the optional authenticated workflow. Those
are planned separately; #108 remains open. Full local gate results must be
recorded with the tested source before publication.

At 9b6f98c the full Go gate, 40 real-worker/870 app/54 extension units,
487 browser correctness cases, eight performance cases and all 45 native cases
passed; the site phase was still queued. That childless, non-owner site waiter
was stopped before integrating accepted widget main bf500d4. This is qualified
phase evidence, not a completed full-gate pass. The current integrated source
requires fresh complete validation before publication.

The complete gate passed at 8059e52 (40 worker, 877 app, 54 extension,
509 browser correctness, eight performance, 45 native and 90 site tests).
Codex subsequently identified aliases that could overwrite the same managed
PNG through another entry. Four failing-first capture cases reproduce same-screen,
other-screen and newly declared default-path aliases, plus independent safe
capture. Capture now checks all normalized managed paths before writing or
declaring a destination. All capture tests and the complete linter pass.
The repaired source includes merged parameter API main 11478b4 and requires
a fresh full gate before publication; the older pass does not validate this fix.

The complete gate passed for the first alias repair at 26b01a9 (43 worker,
877 app, 54 extension, 509 browser correctness, eight performance, 45 native and
90 site tests). Fresh Codex then found planned screenshot destinations were
cleared before managed-file protection. Four failing-first mode regressions
reproduced screenshot/plan overwrite and command execution. Plan destinations
are now checked against every managed file before any plan write, cleanup,
Gantry call or capture command. Ordinary/comps/no-run combinations preserve all
original files and never invoke the command on conflict. All capture tests and
complete lint pass. This appended repair requires another complete gate and
fresh current-head review; the 26b01a9 pass does not validate it.

## Directory alias regression

After the literal-path fix, a real-filesystem regression proved that a capture
output routed through an internal directory alias still replaced a managed PNG
and rewrote the plan. All four modes failed first. Replacement-slot comparison now
uses confined parent directory identities and remaining paths for both planned
screenshots and comp-copy destinations. The four modes refuse before any plan,
cleanup or command; two comp-copy modes preserve managed bytes and declarations.
Escaping/unverifiable screenshot and copy parents retain actionable original
filesystem causes. No new test skip, retry or assertion relaxation was introduced.
Windows fixtures use native junctions with fixed PowerShell code and environment
path arguments; Unix fixtures use relative symlinks.

Complete CLI/filesystem race suites pass (96.5% / 98.0% package coverage), the new
destination comparison/helper functions reach 100%, and Go lint passes. The new
full gate is pending at this appended repair; prior ca781 evidence validates the
preceding head only. Windows junction execution awaits CI. No OS locking guarantee,
live Figma behavior or arbitrary capture-command confinement is claimed.

## Existing filename identity

An isolated invocation of the frozen 267aab binary proved that macOS Unicode
normalization could bypass parent/suffix comparison and delete a managed PNG.
A committed real-filesystem test then failed first on the same case. The guard
now also compares confined Lstat identities of existing destinations, retaining
original metadata failures and treating hardlinks conservatively as conflicts.
Final symlink contents remain unfollowed. The managed-image preservation assertion
runs on every filesystem: actual normalized aliases must refuse before plan or
command, while distinct filenames may capture without modifying the managed PNG.

Complete CLI/filesystem race suites pass at 96.5% / 98.2% package coverage, every
new comparison/helper function reaches 100%, and lint passes. The full gate at
267aab completed its Go phase, then only its verified childless browser waiter was
canceled before tests began because this newly reproduced bug superseded it. The
live coordinator and other tasks were untouched. A new full gate validates the
changed repair; the canceled lane is not reported as a pass.

Windows fixtures assert Go Root's refusal of absolute junctions; Unix fixtures
assert protection across relative directory aliases. No OS is skipped. Windows
execution awaits CI, and no adversarial concurrent-writer lock is claimed.
