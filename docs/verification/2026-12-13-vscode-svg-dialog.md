# VS Code SVG save boundary verification

- **Status:** Headless boundary verified; panel wiring/editor acceptance pending
- **Date:** 2026-12-13
- **Related:** #134

The suite first failed because `svg-save.ts` did not exist. Its 15 consumer cases
now pass, exercising the real authorization log and the workspace filesystem port
through the existing memory-backed VS Code stand-in. Cases cover exact Unicode/
newline UTF-8, selected destination, unchanged source bytes, cancellation, invalid
requests before IO, non-SVG destinations, initial/final source changes, away/back
invalidation, dirty buffers (including during the final source read), clean and
unrelated dirty buffers, the default editor dialog call, and original Error and
non-Error failures from sources/dialog/write operations.

A temporary Node inspector setup ran the committed consumer suite with precise
V8 coverage. Every original save function/block range executed. The only two
unexecuted ranges are Vite-generated export-getter `catch {}` blocks before the
original SPDX header; no dead branch was added to exercise compiler scaffolding.
The runner did not supply source maps, so no source-mapped line percentage is
claimed. This is scoped runtime-range evidence, not a whole-project coverage claim.

Workspace lint/types pass after correcting the test mock's unused parameter and
its narrow URI stand-in type. The exact-head full build/workspace gate is recorded
with the tested commit in PR evidence before publication. No dependencies, locks,
shared shell files, generated source, CI configuration or test budgets changed.

Not verified: live Panel/VscodeHost wiring, real editor dirty/clean buffers and
filesystem refresh, interactive local/remote dialogs, cross-platform filesystem
aliases, external-writer races or Corten. No OS lock or atomic remote replacement
is claimed. This adapter alone exposes no app command; real editor acceptance
remains required before completing the SVG group or #134.

A case-equivalent path regression first saved over an existing dirty destination
in the consumer fixture. The portable guard now retains scheme/authority/query/
fragment identity and checks NFC-normalized path casing. ASCII, Greek sigma and
Unicode normalization cases refuse writes; distinct provider identities still
save. The real editor reproduction and final exact-head results are recorded in
the dependent native bridge layer and PR evidence. General aliases remain
unverified.
