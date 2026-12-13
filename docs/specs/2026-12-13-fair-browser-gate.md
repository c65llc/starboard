# Fair shared browser admission

- **Related:** #171; #139
- **Status:** Implemented; integration verification pending

Registered local gates sharing one resource port receive FIFO admission. A slower
polling waiter retains its place; later arrivals cannot win a port race ahead of
it. Existing exclusive browser/performance ownership, nested owner verification,
exit statuses and descendant cleanup remain unchanged. No job is stopped merely
because it is old, slow or temporarily unobservable.

Waiter registration must survive independent worktrees, support Windows/macOS/Linux,
clean up normal/cancelled/dead jobs, and avoid stale PID reuse expelling a live
waiter. Preserve original causes in actionable errors. No dependencies,
test retries, timeout changes, capability changes or parallel browser execution.
Mixed-version gates remain mutually exclusive; fairness is guaranteed among
updated registered gates after the shared script rolls out to all three tools.

Verify a deliberately delayed older contender, later arrivals, queued cancellation,
dead registration cleanup, nested calls and existing process-group behavior.

The user approved lifecycle/coverage checks in the existing macOS/Linux/Windows
jobs and matching local Make targets on 2026-12-13. Add no new runner jobs.
