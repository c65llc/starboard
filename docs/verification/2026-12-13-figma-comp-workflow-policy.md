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
