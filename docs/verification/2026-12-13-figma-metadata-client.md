# Figma metadata transport verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #108

The fake-server suite first failed because the metadata client did not exist.
It now passes with the race detector and 100% statement coverage. It checks the
fixed API host/path, token header, opaque version, no automatic retries, 429 with
Retry-After, expired/access-denied tokens, missing files, redirects, malformed and
oversized bodies, cancelled/nil contexts and invalid source/credential refusal.
Transport/read errors preserve errors.Is identity while their displayed causes
redact the credential. HTTP response bodies and redirect locations are omitted.
No live token or Figma file is used. No dependency or lockfile changed.

Complete lint initially flagged a test variable shadowing the built-in copy;
renaming that variable fixes lint without changing inputs or assertions.
Full local gates and exact-head Codex/cloud CI remain required before merge.

Not verified: image export/batching, cache/version plans, source/PNG writes,
CLI commands, fixture-PNG Gantry fidelity or the optional authenticated workflow.
This focused infrastructure layer leaves #108 open.

The initial full Go gate passed at a74622e; its browser phase was queued.
That waiter was proved childless and not the active lease owner before stopping
it for parent integration. No full-gate pass is claimed. The current source
inherits the accepted widget base, current contract evidence and encoded-title
parser regression. Fresh complete local gates remain required.

Before publication, an expanded token-output regression showed ordinary/debug
formatting could expand Client's private credential and a value-type retained
error cause. Client now has safe String/GoString representations; RequestError's
GoString uses its sanitized message while Unwrap retains the original cause.
Pointer and value formatting cases pass alongside every metadata regression,
with race detection, 100% package coverage and complete lint. These methods and
the inherited capture repairs still require a fresh full gate before publication.
A further failing-first copied-value case confirmed ordinary formatting also
needed the sanitized Error method on value receivers. That now passes with all
metadata tests at 100% race coverage and complete lint, while Unwrap still retains
the original cause. Pointer and copied-value ordinary/debug output are covered.

## Human-readable retry duration

A recorded-HTTP CLI test exposed that typed RetryAfter survived a 429 response
while Error omitted the actual duration. The transport regression first failed
because its supplied 17-second wait was absent from the message. Error now appends
the positive duration in sanitized text; no retry, sleep or extra request occurs.
The metadata race suite passes with 100% statement coverage and lint passes. The
changed head still awaits its full gate after upstream release blocker #187 is
repaired; the preceding 18c802 gate is evidence for that preceding head only.
