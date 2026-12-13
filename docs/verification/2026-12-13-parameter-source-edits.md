# Parameter source-edit verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #143, #96, #81

Observed red: replaying the new source literals through the old operation lost the
layout; invalid YAML, conflicting values, anchors/aliases/merge keys and unused
operations were accepted because the source field was ignored. A separate red
case showed that an empty marked YAML document acted as null removal. The new
source boundary refuses these cases with ErrBadEdit and actionable input errors.

Focused core/registry/bridge tests pass, including large integer, boolean, quoted
string, multiline, floating-point, non-finite and timestamp source preservation;
inherited widgets and explicit layouts; widget-instance guards; insertion; link
and parameter removal; unsupported tag refusal; and multi-operation atomicity.
Before this evidence commit, coverage in the combined worktree was core 98.8%,
registry 99.4%, bridge 100%, combined 99.0%. The changed apply/valueNode/parser
functions were 100%; package totals retain pre-existing uncovered defensive paths.
No coverage floor was changed. Committed-source full gates and real WASM/native
runs remain pending and must carry their tested SHA before merge.

Standards audit: four checks passed, one warning, one generic test-directory
failure. Go tests are colocated *_test.go files, including these regressions; the
shared checker searches only dedicated test directories. The warning identifies
existing ignored values outside this change; new decoder errors are checked.
Security review of the changed source/test files found no P0/P1 patterns; the
source boundary reuses the existing alias-rejecting decoder. Dependencies,
lockfiles, CI configuration, browser assertions and budgets are unchanged.

Not verified here: Inspector controls, preview/save/reopen/reset, browser
accessibility/CSP, Corten propagation or hosted Penpot. #143 remains in progress.
