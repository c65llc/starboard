# Figma metadata transport verification

- **Status:** Full local gate passed; review pending
- **Date:** 2026-12-13
- **Related:** #108

Recorded-server regressions failed before the metadata client existed. They now
verify the fixed HTTPS origin, token header, one metadata request, strict URL
preflight, context cancellation, bounded JSON, redirects, malformed/read/HTTP
errors and absent versions. HTTP 401/403/404/429 failures retain typed status;
429 preserves RetryAfter and displays the actual wait without retrying or sleeping.

Failing-first credential-formatting tests cover pointer and copied-value normal,
verbose and Go-syntax output. Client/error messages redact credentials, response
bodies and redirect destinations; Unwrap retains the original cause for typed
inspection. A later real-CLI 429 test exposed the absent human retry duration;
the owning recorded-server regression failed until the supplied 17s was visible.

The metadata package reaches 100% statement coverage with the race detector;
complete lint reports zero issues. At 62cc761, `make ci build wasm` passed after
inheriting repaired source/capture guards, offline validation and accepted queue/
coverage infrastructure. The previous bad Airframe module archive is repaired,
with normal proxy/checksum resolution; no verification bypass was introduced.

Not verified: hosted Figma access, geometry/render/download APIs, token environment
composition, registry/cache writes, the CLI, optional workflow or Gantry fidelity.
This layer adds only the metadata API, typed failures and tests. The current PR
records its final tested head and fresh Codex/cloud CI evidence before merge.
