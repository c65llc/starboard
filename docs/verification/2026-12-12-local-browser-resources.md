# Local browser resources verification

Related: #139.

Eight subprocess regressions pass on Node 24/macOS: cross-directory contention,
nested/mismatched ownership, arguments/exit status, native pnpm, invalid inputs,
waiting interruption and child cleanup. Tests failed first for the missing
coordinator, native-pnpm handling and mismatched-owner deadlock.

Validation history (failed runs remain failed):

- `9ea62c9`: `make ci` passed (race/coverage/lint/WASM/design/examples). The full
  coordinated web recipe passed after the observed external gate exited:
  lint/build, 39 core + 768 app + 51 extension unit tests, 485 correctness + six
  performance cases, 24 existing capability skips, seven initial coordinator tests.
- `53bd313`: direct package entry points and eight coordinator tests passed, but
  four Firefox cases exceeded 30 seconds (481 passed, 20 skips; performance did
  not run). Traces show slow startup/axe work. External browser/OS load was seen
  afterward; this does not establish causation. Failed traces are retained in
  `/tmp/starboard-139-failed-browser-traces`.
- `8c5f8f8`: the two-worker policy preserved the exact 515-case planned catalog.
  No Firefox timeout occurred, but one WebKit wheel assertion failed (484 passed,
  20 skips; performance did not run). Its trace sends Ctrl zoom, Meta zoom and
  plain scrolling within 55 ms, before the app announces the zoom burst settled.
  Traces are retained in `/tmp/starboard-139-bounded-failure-traces`.
- `c9c9806`: the wheel test waits for that existing settled-status state before
  its separate plain-scroll gesture. The focused case passed all three browsers;
  the full `CI=1 make web-e2e` gate passed: eight coordinator tests,
  39 core + 768 app + 51 extension units, 485 correctness + six performance
  cases, 24 existing capability skips. All original assertions/timeouts remain.

Security scan: no new P0/P1 patterns or credentials; spawn uses arguments without
a shell. No dependencies or lockfiles changed. Standards audit: four passes,
one warning and one false-positive failure (the generic test-directory check
misses Go's colocated tests and `web/app/test`; its JSON also contains a raw tab).

Cloud review/CI remain required. Companion Airframe/Gantry entry-point PRs adopt the same
wrapper/port; both scripts are hash-checked through the shared-shell manifest. Windows process-tree cleanup and real native hosts are unverified;
Unix signal cleanup is covered. SIGKILL/orphan supervision is outside this protocol.

Codex found an interrupted Make/pnpm child could exit before its descendants.
A regression reproduced the next gate entering during a grandchild's delayed
SIGTERM cleanup. The coordinator now retains the lease until the interrupted
Unix process group exits. All nine subprocess tests and 19 shared-shell hash
checks pass after this fix; the same files and hashes are applied in all apps.
The application builds/browser evidence above precedes this signal-only fix.

The subsequent Linux review reproduced a container PID 1 retaining an exited
zombie, so kill(group, 0) alone could wait forever. Linux now reads /proc state
and ignores Z/X members while retaining live descendants. Parser regressions
cover live/stopped/sleeping processes, zombies, unrelated groups and command
names containing parentheses. All ten subprocess/state tests and 21 manifest
checks pass locally; actual Linux /proc behavior awaits cloud verification.
No system command or third-party dependency is added.
