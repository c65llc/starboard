# Widget foundation and project-command integration

- **Date:** 2026-12-12
- **Related:** #96, #139, #146

The scoped widget canvas now includes main's shared project-menu/undo behavior
and the complete driver repairs merged in #158. The pre-Vitest Brotli fixture
stays inside the shared lease with unchanged size limits and decompression checks.

At 93d1439ec2e7c8a8786d713e280e20a2df913618, the coordinated full
`CI=1 make ci web-e2e vscode-test site` gate passed: Go/race/coverage/lint/build/
design/docs/WASM vet, complete workspace builds and 39 core + 826 app + 53
extension units, 489 browser correctness + 6 serial performance cases, all 43
native VS Code cases across eight suites, and all 90 website cases. The existing
24 browser capability skips remain. Merging current main afterward leaves an
identical tracked tree; this evidence update is documentation only.

Earlier failed/interrupted compression, port and driver attempts remain negative
evidence in the underlying verification notes. No assertion, deadline, retry,
skip, dependency version, lockfile, baseline or coverage floor changed.

Definition forms, remaining validation layers and native Corten macOS/Android
propagation are not established by this foundation. It does not close #96.
Current-head Codex review, resolved threads and every CI check remain required.
