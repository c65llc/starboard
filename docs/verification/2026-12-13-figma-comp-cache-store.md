# Derived cache verification

Related: #108

Consumer tests initially failed because no store existed. The suite now passes
with race detection and 100% statement coverage. It verifies fingerprint-only
JSON, canonical URL equivalence, source/version/dimension invalidation, preserving
other targets, missing/corrupt output, malformed/unsupported/oversized cache state,
PNG byte/pixel limits, insufficient dimensions, unsafe-path preflight, read/close
and write failure causes, no write after cancellation, and bounded encoding.

A further failing-first regression returned a cache hit after cancellation during
PNG hashing; reuse now checks cancellation again before returning a hit. No branch
was added merely to satisfy coverage: the fixed JSON document contains only
integers and string maps, so encoding has no invented failure path.

Not verified: live provider traffic, operating-system atomic writes (owned by the
existing OS filesystem adapter), project write orchestration, CLI/workflow
integration, browser/native behavior or pull-to-Gantry acceptance. The full local gate result and exact tested source SHA are recorded in PR evidence
before publication; focused coverage alone does not establish that result.

## Staged image proof

The original cache head 6851c25 completed its full local gate. Before CLI wiring,
a new consumer regression exposed a later race: after adding the explicit staged
digest input, the old Record behavior still accepted a valid human-edited PNG as
provider output. That test failed first with a nil error. Record now validates
ExpectedImageDigest before reads and compares it with the actual committed PNG's
fingerprint before updating derived state. A mismatch leaves the human PNG and
prior cache byte-for-byte unchanged; reuse remains false for the edited PNG.

The updated cache suite passes with race detection and 100% statement coverage;
lint passes. The upstream packaging repair is accepted. The changed recording API and current
parent integration have passed the full local gate, with exact source SHAs
recorded in PR evidence before publication. No checksum bypass, assertion
relaxation or unchanged failed-gate retry is used. The original 6851 gate alone
does not validate the changed recording API.
