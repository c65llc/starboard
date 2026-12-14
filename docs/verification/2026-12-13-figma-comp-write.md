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
