# Comp project snapshots

`Prepare` captures immutable loaded sources and selected comp PNGs before provider
work. Supply a confined project `fs.FS`, its loaded source map, and the complete
selected targets. It validates targets and portable paths before reading, rejects
source/output overlap and stale loaded sources, and bounds reads to 32 MiB.

Call `transaction.Verify(ctx)` after asynchronous work to reject changed, removed
or newly created files. `ConflictError.Path` names the first changed path in sorted
order. `SnapshotError` wraps filesystem, planning and cancellation causes and gives
a next step. Verification performs no writes and holds no OS lock; callers must
recheck at write boundaries and use the existing atomic project writer.

Run `go test -race -cover ./internal/compapply` from the repository root. All tests
use in-memory project files and injected read/close/cancellation failures. No new
dependency or account is required. Primary write orchestration is a separate layer.

`transaction.Plan(changes)` binds staged changes to the captured targets and
returns independent PNG bytes plus registry edits through `core.Edit`. The input
PNGs must already be validated by `compsync.Service`. Planning preserves authored
URLs, comments, legacy comp entries and literal form-factor keys (including dots).
Unknown/duplicate targets, conflicting shared outputs, inconsistent provider-file
versions and invalid captured metadata return `PlanError` with the original cause
when available. Planning performs no filesystem access or writes. A later writer
must verify snapshots and write all PNGs before recording registry versions.
