# Shared driver verification

- **Date:** 2026-12-12
- **Related:** #139, #153, #154, #156, #157

Original negative evidence: the library-arrow driver lost focus to the picker's
late restoration; a native profile exceeded the 103-byte IPC path limit; Firefox
CI timed out waiting for Ctrl+wheel zoom. Those runs remain failures. Prior
candidate runs passed targeted picker Chromium/WebKit and wheel three-browser
checks, full correctness/performance checks, and all eight native suites.

This main-based PR verifies the combination independently. Its added complete
profile regression first failed because a settings fixture outside logs was lost;
it passes after copying the whole disposable profile before cleanup. Filesystem
failure tests retain diagnostic state and original causes without throwing over
a suite failure. The same artifact root and existing assertions/deadlines remain.

Required before merge: full Go/build/unit, targeted three-browser wheel and picker
checks, complete browser/performance and native suites, current-head Codex review
and every CI check. Local success alone does not prove Linux Firefox behavior.
No production UI, dependency, lockfile, generated baseline or CI workflow changes.

The first combined bb6d630 run failed WebKit canvas.spec.ts:990 after 488
correctness cases passed (20 existing skips). The preserved trace shows
aria-busy=true immediately before the second pointerdown after undo; redraw
completed only afterward. The #157 driver now waits for readiness. That failed
run did not reach performance or native suites and is not a passing gate.
