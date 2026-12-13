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
integration, browser/native behavior or pull-to-Gantry acceptance. The complete
local gate is pending; focused tests do not claim that gate has passed.
