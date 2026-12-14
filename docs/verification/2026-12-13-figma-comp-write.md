# Primary comp write verification

Related: #108, #187

Real-PNG consumer tests initially failed because Apply was absent. The race suite
now passes with 100% package statement coverage and lint reports zero issues.
It covers PNG-before-registry order, unchanged bytes, invalid setup/selection,
initial source/output conflicts with zero writes, exact partial paths and original
write failures, source/next-output edits between two PNG writes, cancellation and
newer image edits after earlier writes, and successful two-image sequencing.

A further test failed first because a newer image after the last PNG write was
reported as success when no version changed. Apply now verifies final state in
all cases. Cancellation following the final registry commit returns all completed
paths and retains the cancellation cause without incorrectly rolling back files.
Tests assert no version recording after earlier conflicts and preserve human edits.

Not verified: OS atomic replacement (the existing osfs adapter owns it), locks
against arbitrary concurrent processes, CLI/workflow integration, live provider
accounts, browser/native behavior or pull-to-Gantry acceptance. The upstream packaging repair is accepted. The full local gate passes on the
publishable source; PR evidence records its exact tested SHA and command. Focused
checks alone do not establish that result; checksum verification remains enabled.

The accepted planner squash is integrated append-only. Both existing local
document placement and the current remote writer history are ancestors. The
complete expected tree was asserted using the reviewed planner source as the
logical merge base; the only main-integration conflict was the package README.
Accepted main's complete planner package was first proved identical to the
reviewed planner. Unrelated SVG/Penpot/theme additions remain present. Current
head gates and review are required again; PR evidence carries their result.

Codex finding4909341668 reproduced: on a case-insensitive filesystem, the
second authored spelling conflicted with the transaction's first successful PNG
write, leaving versions unchanged. A real atomic filesystem adapter with
deterministic case folding reproduces this on Linux too. The regression requires
one actual PNG replacement, both registry versions and authored paths preserved,
plus retained human edits and original identity-error causes. The OS identity port
is checked against real hardlinks before/after atomic replacement, missing files,
invalid paths, metadata failures and actual case-sensitive/insensitive semantics.
These tests do not weaken stale-edit detection or imply arbitrary-process locks.

The new alias race regressions pass: compapply remains100% statements, osfs98.2%,
and the new current-file identity boundary is100%. A distinct case-sensitive
filesystem still requires both authored PNG replacements. Exact-head full gates
and fresh Codex review remain required after publication of this fix.
