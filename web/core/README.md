# Starboard web core

The private workspace package exposes the Go core through a typed WebAssembly
worker client. Browsers and native VS Code panels use the same lint, format,
render, model and edit facade. It contains no UI framework or project persistence.

Use the repository's Go toolchain, Node 24 and pnpm 12. From the repository root,
run `make build wasm`, then run `pnpm install --frozen-lockfile` and `pnpm build`
from `web/`. Consumers import `@c65llc/starboard-core` or its `/node` entry point.

```ts
import { createNodeCore } from "@c65llc/starboard-core/node";
const core = createNodeCore();
try {
  const result = await core.lint(files);
  console.log(result.errors);
} finally {
  core.close();
}
```

Configuration and each public operation are documented on the exported types in
`src/`. Source-mode imports need the matching `dist/starboard.wasm` and Go runtime
prepared by `make wasm`; build-generated declarations and JavaScript live in `dist`.

Run `pnpm test` from this package, or the repository's `make web-test`. The test
entry point prepares the current WASM's Brotli fixture before Vitest starts. It
uses a unique temporary directory, removes it after success/failure/cancellation,
and forwards CLI filters (for example `pnpm test --testNamePattern 'size budget'`).
The size check still enforces 8 MiB raw and 2,000,000 compressed bytes and verifies
that decompression equals the current WASM. Fixture preparation is not a test of
compression speed. Direct Vitest invocation does not prepare this fixture.
