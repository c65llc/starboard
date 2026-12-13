# Local Penpot protocol verification

- **Date:** 2026-12-12
- **Related:** [#112](https://github.com/c65llc/starboard/issues/112)
- **Status:** Local evidence; hosted acceptance remains open

A disposable Docker deployment and fresh headless Chromium context exercised the
real 2.20.0 editor and RPC server. The recorded fixture sequence and limits are
listed in [the specification](../specs/2026-12-12-penpot.md) and its fixture README.
The synthetic account's email was normalized; credentials stayed in memory.
Docker containers, volumes and network were removed after capture. Browser and
loopback plugin server exited successfully.

The local probe verified flex and grid track readback, persisted plugin data,
component/instance creation, persisted color-token binding, a 320x240 PNG signature
and IHDR, ordinary JSON versus Transit negotiation, file revision 0 to 2, and a
comment thread with a reply and resolved-state readback. A separate fixture
consistency check verified all ten JSON documents, successful HTTP statuses
(including empty-body 204), cross-file shape/component identifiers, revision,
token and comment facts, and absence of credential keys. Its initial assumption
that every successful status was 200 failed; the spec and check were corrected
from the recorded 204 response before commit. `make ci build` passed locally.

Not verified: hosted Penpot, other versions, unattended PAT-to-editor access,
exporter-service or MCP rendering, active token-set behavior, concurrency/conflict
writes, error cases, visual equivalence and platform pixel baselines. No network
consumer or new test dependency is introduced by this documentation change.
Consumer tickets must add their own failing-first protocol/error tests before
implementation. #112 remains open.
