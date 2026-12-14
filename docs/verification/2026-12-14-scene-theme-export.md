# Themed scene export verification

- **Date:** 2026-12-14
- **Related:** #107, #113

Failing-first public CLI tests rejected the absent theme/mode flags. Once flags
were registered, full-document parity with core exposed missing linked design
files in HostFiles: the CLI validated the contract on disk, then the core scene
silently fell back to neutral because its snapshot omitted that contract.
The export snapshot now includes the located contract and, when required, its
Airframe locator. Read failures retain their cause and a recovery step.

Consumer tests compare every screen/widget document field to core scenes across
neutral/base/dark/compact requests, verify mode-order and explicit-theme parity,
compare stdout with separately written documents, and preserve destination/source
files on invalid modes or missing/unusable contracts. An explicit custom contract
works with no Airframe manifest and leaves source files unchanged.

The full make ci gate, CLI/wasm builds, command-reference checks and full web
install/lint/build/tests pass locally. CLI package coverage is 96.3% against its
95% floor; no coverage limits were changed. The standards audit reports five
passes, one existing unchecked-return advisory and zero failures. A scoped
security scan/manual review reports zero P0, P1 or P2 findings across the three
changed Go files, including tests. No dependencies or generated files changed.
Current-head Codex review and original/merge-queue CI remain required. No native Penpot/Figma import, actual
editor token persistence, hosted compatibility or visual fidelity was verified by
these CLI tests. Those remain acceptance work on the plugin issues.

The first full gate caught the documented help block's spacing after adding
flags; it was updated to the actual CLI output. The complete gate then passed,
including all command-documentation examples. Filesystem changes between strict
theme validation and subsequent locator/contract reads have defensive original-
cause diagnostics; no artificial I/O hook was added to force those race branches.

Cloud site checking exposed one additional public synopsis copy in
`website/src/llms.txt`. Its existing binary-parity regression failed against the
new flags; the authored source now lists the same theme/mode syntax. The full
local site build, link/CSP/unit checks and Chromium acceptance are required for
this documentation follow-up, with exact commit evidence in the PR.
