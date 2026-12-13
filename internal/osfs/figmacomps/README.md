# Figma comp provider

This OS boundary reads `FIGMA_TOKEN` and adapts the bounded Figma API client and
anonymous public-network PNG downloader to `compsync.Service` ports. It never
writes project files or cache state. It uses only standard-library dependencies.

Use `provider, err := figmacomps.New()` and supply the provider as the service's
Versions, Frames, and Images implementations. Missing credentials return an
act-on-next-step error. `NewWith` supports trusted dependency composition for
recorded HTTP tests; injected downloaders must maintain the bounded public HTTPS
and validated PNG contract. Requests retain caller cancellation and typed causes.

Run `go test -race -cover ./internal/osfs/figmacomps` from the repository root.
Tests use a local fake Figma API and fixture PNG bytes; no account is required.
