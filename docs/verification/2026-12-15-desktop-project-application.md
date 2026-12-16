# Native project command application verification

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

The state queue serializes native commands with edits. Mutating intent reloads
partial writes even when execution fails, preserves separate execution/refresh
causes and discards edits based on the older files. Read-only operations retain
queued edits. Opening/closing a project invalidates late outcomes.

Controller tests cover desktop capability, pending-change refusal, immutable
commit/agent validation, copied selections, duplicate prevention, cancellation
before and after IPC, original cancellation errors, stale results and preview
receipts tied to exact project/session/files/settings. Initial tests failed for
the missing state and controller APIs, then caught a mutable context snapshot.

Focused state/controller tests: 59 passed. Full gates and exact tested commit
will be recorded in the PR evidence table. Not verified here: rendered dialogs,
packaged native confirmation and cross-platform process behavior.

Additional regressions cover a newer project still loading and retaining both
cancellation-bridge and original command failures. Both failure causes remain
visible with recovery advice.

Controller regressions distinguish read-only cancellation from mutation refresh and
report unexplained termination without exposing a null exit code. Original native
stderr and actionable recovery instructions remain available. Failure summaries are
bounded excerpts; the complete retained diagnostics remain in the scrollable output.

Delayed cancellation failures are published only while their exact request still
owns the controller. Three failing-first regressions cover a successor that is
still running, completed successfully, or failed with its own diagnostic.

The mutation refresh invalidates queued edits at both entry and completion,
including refresh failures. Six failing-first cases queue an old draft during
reads, stamps and model derivation, with successful and failing refreshes. A
separate ownership regression preserves edits in a newer project while an older
refresh settles; fresh edits after refresh remain writable.
