# Comp snapshot verification

Related: #108

Consumer regressions initially failed because the snapshot package was absent.
The race suite now passes with 100% statement coverage and Go lint reports zero
issues. Tests cover unchanged and shared targets, input mutation isolation,
added/removed/changed PNGs and sources, stale loaded sources, missing configuration,
source/output overlap, unsafe paths rejected before reads, 32 MiB read bounds,
read/close causes, actionable error text and cancellation during the final read.
A nonportable source-path regression failed first, then passed after backslash,
colon and NUL source names were rejected before filesystem access.

Not verified: primary writes, cache mutation, CLI/provider composition, actual OS
concurrent writers, live accounts, browser/native behavior or Gantry acceptance.
The full local gate passes on the publishable source; PR evidence records the
exact tested SHA and command. Snapshot checks do not claim a filesystem lock
or eliminate the interval between a verification read and a subsequent write.
