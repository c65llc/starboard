# Static scene validation for the Penpot plugin

- **Status:** Accepted
- **Date:** 2026-12-13
- **Related:** #113, #106
- **Extends:** The public version 1 design scene contract

## Context

The plugin accepts pasted or selected JSON and must reject invalid scenes before
SDK writes. The authoritative draft 2020-12 schema already lives in
internal/schema/scene.schema.json. Plugin execution must not require runtime
evaluation or network schema resolution.

## Decision

Use pinned AJV 8.20.0 as a build dependency to compile that exact schema into
static validation code. Reuse the workspace's existing TypeScript and Vite
versions to emit declarations and bundle the generated validator. The package
reuses the public core types while retaining the schema's optional legacy insets. No Penpot SDK package is added. Bound
input before validation and retain original syntax errors as typed causes.

Alternatives considered: handwritten checks duplicate and drift from the public
schema; runtime AJV compilation needs dynamic code generation in the plugin;
a separate WASM validation API adds a worker/API surface for an existing schema.

## Consequences

The requested workspace package adds a local core dependency and pinned build
tools to its lockfile importer. Generated validators stay in ignored build output.
The plugin ships static JavaScript rather than the AJV compiler. Tests exercise
the built public library and actual CLI exports; coverage of authored input logic
is reported separately from generated schema code. A schema change requires a
new build and compatibility tests. No host draw capability is exposed by this
input layer.
