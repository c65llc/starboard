# Applying staged Figma comp updates

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108, #187

Apply a pure validated update plan to the same project filesystem captured before
provider work. Verify all snapshots before any write, loaded sources and the
relevant output before each PNG write, then all expected files before each
registry write. Track expected bytes after own atomic writes. Commit every PNG
before any recorded version; omit byte-identical files. A failure must retain its
original cause and return the exact completed write paths without implying rollback.
No writes occur for invalid plans, stale initial sources/outputs or cancellation.
A concurrent edit after an earlier write must prevent subsequent version recording.
These verification boundaries do not claim an OS lock against arbitrary writers.

Use the existing atomic WriteFile port. Plan owns independent staged bytes; no
cache write belongs in this primary transaction. Cache updates follow successful
primary writes and remain best-effort in the later CLI orchestration. Full gates
are explicitly blocked by #187 until the upstream module release is valid; targeted
regressions and lint can proceed without bypassing checksum verification.

After the final write, verify every expected file again even if no registry version
changed. A newer image/source or cancellation at this boundary returns its cause
with all completed paths intact. This does not undo committed writes or claim a
lock after verification. Cache recording must independently bind to staged PNG
digests, because a human may edit a file after Apply returns.
