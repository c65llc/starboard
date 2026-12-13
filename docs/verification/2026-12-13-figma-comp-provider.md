# Figma provider verification

Related: #108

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
acceptance. The full local gate remains pending on the CLI harness repair #183;
its preceding resolution layer exposed that coverage race. No retry is counted
as success and no assertion or coverage floor is relaxed.
