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

The follow-up at `53bd313` also coordinated direct package entry points. Its
unit/build checks passed, but the seven-worker browser run failed: four Firefox
cases exceeded their unchanged 30-second deadline (481 passed, 20 existing
capability skips; performance did not run). Traces include slow browser startup
and axe evaluation. A separate unwrapped browser workload and substantial OS
background CPU use were observed after the failures; that observation does not
prove causation. This run remains failed, with traces retained outside the repo.

Resource-policy correction: bound the correctness pool to two workers, keeping
the single-worker performance lane, every test, assertion and timeout. Compare
the complete planned test catalog before/after and run the full gate again.

The two-worker run preserved all 515 planned cases and removed the Firefox
timeouts, but still failed one WebKit wheel case (484 passed, 20 existing skips;
performance did not run). Its trace sends Ctrl zoom, Meta zoom and a plain wheel
within roughly 55 ms, before the app announces that the zoom burst has settled.
The plain wheel is lost with scroll unchanged. The test now waits for that
existing settled-status state before beginning its distinct plain-wheel gesture;
all original pan, zoom, worker-count, page-scroll, axe and CSP assertions remain.

Other UIJig repositories must opt into the same wrapper/port. Windows process-tree
cleanup and real native desktop hosts are not verified here; ordinary Unix signal
cleanup is covered, while SIGKILL/orphan supervision is outside this protocol.
