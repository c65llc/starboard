# @c65llc/starboard-core

The private workspace package runs Starboard's Go core as WebAssembly in a
worker. Browser hosts use `createCore({wasmUrl})` from `@c65llc/starboard-core`;
Node hosts use `createNodeCore()` from `@c65llc/starboard-core/node`. Calls return
promises and share the same typed protocol and core behavior as the CLI.

## Installation and configuration

Use Node 24 and the workspace's pinned pnpm through corepack. From the repository
root, run `make build wasm`, then install with `cd web && pnpm install --frozen-lockfile`.
No registry publication is required for workspace consumers. Browser hosts supply
the WASM URL; Node defaults to the built package's module, with optional
`wasmPath`. Client options include a worker timeout. Close the client when its
host is disposed to terminate the worker.

## Development

Run `make ci web-test` from the repository root for Go race/coverage/lint gates,
CLI/WASM/full workspace builds and unit tests. Core tests run the real module in
a Node worker and compare shared outputs with the CLI. `make web-e2e` adds the
browser application checks. Package test commands use the repository resource
coordinator; full builds must precede real-WASM tests.

## Design scenes

`core.scene(files, screen, formFactor, theme?)` returns a `SceneDocument` in a
worker; an empty form factor selects the screen's first. For a standalone widget,
use `core.widgetScene(files, widget, theme?)`. Both browser and Node entry points
export the types. Unknown source IDs or invalid projects reject with actionable
`StarboardError` messages; theme arguments use the same strict shape as render.

Scenes retain resolved bounds, authored layout intent, widget references and
validated token bindings. Omit theme for neutral paint and empty binding maps.
For example, `await core.scene(files, "trip.timeline", "phone", {modes: {appearance: "dark"}})`
selects the linked design's dark mode. See the versioned scene schema and
`docs/reference/design-scene.md` for fields and adapter limits.

## Node usage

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

## Size fixture

Run `pnpm test` from this package, or the repository's `make web-test`. The test
entry point prepares the current WASM's Brotli fixture before Vitest starts. It
uses a unique temporary directory, removes it after success/failure/cancellation,
and forwards CLI filters (for example `pnpm test --testNamePattern 'size budget'`).
The size check still enforces 8 MiB raw and 2,000,000 compressed bytes and verifies
that decompression equals the current WASM. Fixture preparation is not a test of
compression speed. Direct Vitest invocation does not prepare this fixture.

## New project plans

`await core.init(["web", "ios"])` returns the CLI's canonical starter files,
including `.gitattributes` and generated reference pages. No filesystem is read or
written. An empty selection matches `starboard init` without platform options;
invalid names reject with an actionable `StarboardError`. A caller must obtain a
destination capability and refuse existing content before writing the plan.
