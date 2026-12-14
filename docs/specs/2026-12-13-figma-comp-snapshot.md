# Figma comp project snapshots

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

Before network work, preflight every selected comp and capture immutable copies of
all loaded source files plus every unique selected PNG's bytes or missing state.
Reject output/source overlap and stale loaded sources. Bound reads to 32 MiB.
Verification must reject added, removed or changed files with a named conflict;
filesystem/cancellation failures preserve their original cause and next step.
No network or writes occur. Caller mutations of source/target inputs cannot alter
the snapshot. These checks detect changes at verification boundaries; they do not
claim to provide an operating-system lock against arbitrary concurrent writers.

The next focused layer will precompute source-preserving registry edits, verify
snapshots before and during atomic writes, commit PNGs before recorded versions,
and report partial writes accurately. Derived cache updates remain best-effort.
