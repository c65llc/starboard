# Comp batch planning verification

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #108

Consumer tests failed before batch planning and fingerprinting existed. All cases
pass with race detection and 100% package statement coverage; full lint passes.
Coverage includes canonical file/node deduplication across cosmetic URL changes,
stable ordering, unchanged inputs, empty selections, invalid identity/dimensions/
portable PNG paths, duplicate targets, conflicting outputs and original parser
causes. Same-frame shared paths remain supported.

Every semantic input invalidates the fingerprint; cosmetic source changes and
digest hex casing preserve it. Invalid versions/digests/comp boundaries reject
with typed causes. `make ci build wasm` passed at
`bc70b6d8fdee30ce27b7b2908fe3c2862e8a3ae8`, after integrating the current scale
parent and accepted metadata ancestry. The publication head records this evidence
and must pass the same gate. No dependencies, locks, generated source or CI changes
are introduced by this layer.

Not verified here: network calls, registry selection, cache/file writes, CLI
pull/check, hosted workflow or Corten runtime. Those are separate application and
host layers; #108 remains open.

## Portable output collision review correction

Codex found that differently cased paths could designate one output slot on
macOS/Windows while referencing different frames. Eight ASCII/directory/extension/
Unicode case-fold regression cases failed before the fix. `BuildBatches` now uses
the same Unicode `strings.EqualFold` comparison as filesystem destination preflight,
while keeping each authored path unchanged. Same-frame shared outputs remain valid.
The full race suite passes with 100% compplan package statement coverage. The
exact-head full `make ci build wasm` evidence is recorded in the PR before pushing;
no IO, dependency, timeout, retry, capability or coverage-floor change was made.
