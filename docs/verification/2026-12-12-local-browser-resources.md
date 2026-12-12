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

Pending: the isolated complete web gate and cloud CI. Another unwrapped local
browser gate was confirmed live, so this run waits rather than competing with it.
Other UIJig repositories must opt into the same wrapper/port. Windows process-tree
cleanup and real native desktop hosts are not verified here; ordinary Unix signal
cleanup is covered, while SIGKILL/orphan supervision is outside this protocol.
