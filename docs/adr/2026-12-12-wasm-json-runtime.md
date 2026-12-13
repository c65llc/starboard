# Classic encoding/json in the WASM bundle

- **Status:** Accepted
- **Date:** 2026-12-12
- **Related:** #106
- **Supersedes:** None

## Context

The complete scene worker linked 8,400,227 bytes with the default Go 1.27 JSON
backend, exceeding the unchanged 8,388,608-byte raw budget by 11,619 bytes.
Stripping symbols and paths was already enabled. Dropping fields would damage
the shared design-tool contract. The pinned Go toolchain also provides the
classic encoding/json implementation through GOEXPERIMENT=nojsonv2.

## Decision

Use that backend for WASM build and vet. Test all project libraries linked by
the WASM entry point under the same backend and reject json/v2/jsontext linkage.
Keep native builds on their default backend and retain real-worker/CLI parity
and raw/Brotli size tests. No wire contract or threshold changes.

## Consequences

At complete worker candidate 6f4dba7 the classic build measured 7,430,945 bytes
and all 40 real-worker tests passed, alongside core and bridge Go tests. This
saves 969,282 raw bytes. The build now depends explicitly on an option of its
pinned toolchain; a future Go upgrade must re-evaluate it and pass these gates.
Browser, native host and Linux CI verification remain required after integration.
