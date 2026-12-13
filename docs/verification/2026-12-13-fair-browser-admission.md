# Fair browser admission verification

- **Related:** #171
- **Status:** Queue foundation; full gates and platform CI pending

The real-process regression first reproduced a later contender overtaking an
older waiter. The strengthened probe delays both early bind attempts and passes
with integrated ordered admission. Integration is delivered in the next layer.

Queue foundation regressions exercise live identity order, normal/idempotent
cleanup, PID reuse with a wrong nonce, a temporarily unresponsive older peer,
probe cancellation, dead-process cleanup, registration errors and resource-port
collision replacement failure. A filesystem registration error failed first:
cleanup masked the original cause. The correction preserves that cause and
closes all created probes even if metadata cleanup itself fails.

The foundation does not change active gate admission. Native browser/performance
workloads, Windows/Linux behavior and synchronized Airframe/Gantry rollout remain
unverified for this new queue until their gates and CI run. No test retries,
capability skips, deadline changes, dependencies, lockfiles or CI edits were added.

On macOS, all 16 foundation/coordinator process tests pass. The pinned standards
audit reports 11 passed, one warning and zero failures. Its initial test-directory
failure was corrected by placing the actual queue regressions under
`tests/scripts/` and importing them from the existing gate suite. The remaining
warning names pre-existing path scoping in ci.yml/release-drafter.yml; neither is
modified. Changed-source security scan: zero P0 critical, zero P1 high and zero
P2 warnings across the queue module and its regression source. No dependency
manifest or lockfile changed, so no dependency-age exception was needed.
