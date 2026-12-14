# Figma comp pull orchestration verification

Related: #108. The controller composes immutable snapshots, file-batched provider
pulls, primary PNG/registry writes and best-effort derived cache recording.
CLI dispatch and physical destination preflight ship in the dependent layer.

The first real-command tests failed because `comps pull` was not registered.
Those command acceptance tests are preserved for the dependent layer; this layer
exercises the controller directly through its filesystem and provider ports.

`go test -race -coverprofile=... ./internal/cli` passes with 96.9% package coverage;
both new controller/report functions have 100% statement coverage. Real local
HTTPS responses exercise the bounded Figma client and provider adapter. Real PNG
bytes are preserved. Tests cover exact partial write paths, cancellation before
provider construction, provider construction/rate-limit errors and actual
Retry-After, warm reuse, empty selection, cache read/write failure warnings and
unchanged source/PNG content when a warm cache is corrupted.

The cache-corruption fixture first performs a successful pull: hand-authored YAML
can be canonicalized by registry edits even when its versions already match, so
raw hand-authored source bytes are not a valid no-op baseline. The regression
checks the exact committed warm source and images instead.

The complete local gate is required at the committed head before publication;
its SHA and result belong in the PR evidence table. Not verified here: command
routing, real hosted Figma, the Gantry consumer chain, optional-token CI workflow,
or native Corten acceptance. No retry, skip, checksum or capability changes.

Current parent inheritance preserves the separately published controller
integration980fc25 and metadata parentcb4f574, including reviewed writer02303cc
and capture4e7b8d1. The ordinary merge is conflict-free and its complete expected
tree is asserted. The controller implementation and its consumers are unchanged.
The inherited filesystem trap row is joined to its Markdown table. All parents
still require actual acceptance; current-head gates, review and CI remain required
before queueing this layer. No live provider or hosted-workflow claim is added.
