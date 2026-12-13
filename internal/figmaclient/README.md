# Figma API transport

This internal infrastructure package reads file versions and version-pinned frame
bounds and batched PNG export references for Figma-backed comps. It uses only Go's standard library and the pure
`internal/figma` source parser; it is not imported by the offline parser.

The application supplies `FIGMA_TOKEN` from its environment to `New` and passes
caller contexts to `FileMetadata`, `FrameBounds` and `RenderImages`. Group frame URLs by file and
read metadata once before requesting a deduplicated geometry batch at that
version. `RenderImages` requests a single finite PNG scale from 0.01 to 4,
with absolute bounds, and returns opaque references. Their string, debug and
JSON representations omit signed addresses. Anonymous downloading uses the separate NewPNGDownloader port below;
local writes belong to the application controller. A nil transport uses Go's default transport; tests inject a fake-server
transport. No install step or extra configuration is needed beyond the root Go
module.

Requests use the fixed HTTPS API origin, refuse redirects, have a 30-second
ceiling and accept at most 1 MiB of JSON. `RequestError` exposes HTTP status and
Retry-After delay without retrying automatically. Displayed errors redact the
credential; errors.Is/errors.As retain transport/decoder causes. Response bodies
and redirect locations are excluded from diagnostics.

Run `go test -race ./internal/figmaclient` from the repository root. Fake-server
fixtures cover batching, version pinning, HTTP/read failures, rate limits,
malformed payloads, cancellation and secret-free output. No live account is
needed. The complete repository gate is `make ci`.

`NewPNGDownloader().Download(ctx, reference)` fetches an opaque render reference
without the authenticated client. It disables proxies and redirects, resolves
public addresses and pins the dial to those answers while verifying the original
TLS hostname. Requests have a 30-second ceiling; PNGs are limited to 32 MiB and
32 million decoded pixels. A valid complete PNG is returned unchanged. Download
errors preserve causes without displaying signed URLs; no cache or file is written.

Positive RetryAfter durations also appear in RequestError.Error, so human callers
can see the provider's actual wait without inspecting headers or response bodies.
No retry or sleep is automatic.
