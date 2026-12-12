# Local browser resources verification

Related: #139.

- Seven subprocess regressions pass on Node 24/macOS. Separate working
  directories contend for one port; a waiter cannot stop its owner. Nested
  ownership, argument/exit-status preservation, native pnpm entry points, invalid
  inputs, waiting interruption and child cleanup are exercised.
- The original regressions failed before the coordinator existed. A separate
  regression reproduced pnpm 12's native-entry incompatibility before its fix.
- `make ci` passed: format/SPDX, lint, actionlint, WASM vet, race tests, package
  coverage, tidy, examples and design/render consistency checks.
- The security scan of the new scripts found no P0/P1 patterns or credentials.
  Arguments go to spawn directly, without shell interpolation. No dependencies,
  lockfiles, browser assertions or timing budgets changed.
- Standards audit: four passes, one warning and one existing false positive:
  the generic test-directory check does not recognize Go's colocated tests or
  `web/app/test`. Its JSON also includes an unescaped tab from an existing Go
  ignored-error warning. Neither represents a new test failure.

The coordinated complete web gate passed against source commit `9ea62c9` after
the previously observed unwrapped local browser gate exited. It ran the exact
`browser-web-e2e` recipe behind `browser-gate.mjs` (with a shell waiter for that
observed PID): workspace lint, full build, seven coordinator regressions,
39 core + 768 app + 51 extension unit tests, then 485 browser correctness cases
and six performance cases. The 24 existing capability skips are unchanged.
No failing browser run was retried. Cloud review and CI remain pending.

Follow-up validation is queued after the live PR #133 gate: direct package
unit/e2e/integration scripts now also enter the coordinator, so the README's
direct commands cannot accidentally bypass the Make wrappers. The full web gate
will exercise the real nested entry points before this follow-up is pushed.

Other UIJig repositories must opt into the same wrapper/port. Windows process-tree
cleanup and real native desktop hosts are not verified here; ordinary Unix signal
cleanup is covered, while SIGKILL/orphan supervision is outside this protocol.
