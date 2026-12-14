# Figma provider verification

- **Status:** Locally verified; current-head review and CI required
- **Date:** 2026-12-13
- **Related:** #108

Recorded fake HTTP integration passes with race detection and 100% adapter
statement coverage. Two frames in one file produce one metadata, geometry and
image request, with pinned version and shared scale. Original PNG bytes and
actual decoded dimensions survive composition through the application ports.

Tests cover all three ports' rate-limit status and RetryAfter propagation,
missing environment/dependencies, zero receivers, sanitized formatting, malformed
PNG decoder causes, actual undersized dimensions and a later download failure
returning no earlier partial images. Go lint passes.

Not verified: live Figma accounts, real signed CDN downloads in this layer,
project/cache writes, CLI integration, workflow integration, or pull-to-Gantry
acceptance. The complete local gate, CLI and WebAssembly builds now pass on
the accepted-parent adapter. The earlier CLI harness repair is merged and
included. The exact tested commit is recorded in PR evidence. No dependency,
assertion, retry, limit or coverage floor was changed by this adapter.
