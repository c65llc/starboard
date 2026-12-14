# Comp patch policy verification

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #108

The new Node test first failed because the policy module did not exist. After
implementation, all five cases pass, including real Git raw/numstat NUL records
for an external PNG containing an apostrophe, brackets, spaces and Unicode.
Negative cases cover traversal, control/bidi characters, metadata directories,
invalid UTF-8, mismatched/duplicate/rename records, unsupported reports, executable
and symbolic modes, PNG deletion, text attributes and invalid PNG signatures.
The pure policy has no dependencies, filesystem writes or subprocess calls.

`make comps-workflow-check` is included in the local gate and CI Gate.
Workflow integration, hosted authenticated execution, live Figma exports and
cloud execution of this new check are not yet verified by this layer.

Current Gantry parent3acd072 is inherited by a conflict-free ordinary merge
whose complete expected tree is asserted. Accepted writer/capture main045816f
is an ancestor, and the readable-source preflight fix is retained. The authored
pure policy and tests are byte-identical to their reviewed1e07fae source. Run
current full gates, real consumer and tagged lint before publication; old receipts
are historical and actual parent acceptance remains required. Pending workflow
regressions remain preserved by exact stash SHA and a binary patch.
