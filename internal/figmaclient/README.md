# Figma metadata transport

This internal package reads an opaque file version from the fixed HTTPS Figma API
origin. It has no filesystem/environment access and uses only standard-library
networking. The OS boundary supplies the environment credential to New; a nil
transport uses the standard transport, and trusted injected transports support
recorded HTTP fixtures.

Construct `client, err := figmaclient.New(credential, nil)`, then call
`metadata, err := client.FileMetadata(ctx, frameURL)`. Input URLs and credentials
are validated before requests. Requests honor context cancellation, use a
30-second timeout, reject redirects and bound JSON responses to 1 MiB. No PNG is
rendered or downloaded by this metadata layer.

RequestError retains status, a typed RetryAfter duration and the original cause
through Unwrap. Its human/debug message excludes credentials and response bodies.
When RetryAfter is positive, Error includes the actual wait, such as `17s`.
No retry or sleep is automatic. Use errors.As/errors.Is to inspect typed failures.

Run `go test -race -cover ./internal/figmaclient` from the repository root.
All tests use recorded local HTTP responses and synthetic credential sentinels;
no live account or new dependency is required.
