# Preserve Figma comp metadata beside normalized paths

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108
- **Extends:** Existing comp path and editable screen-property contracts

## Context

Comp consumers currently use global/per-form-factor strings, and the public
editable property map replays those values. Flattening a new source object to
its PNG path would silently erase its remote identity/version on later edits.
Capture also seeds new form-factor declarations from normalized paths.

## Decision

Keep normalized per-form-factor paths for existing offline consumers and retain
typed Figma source records separately in the parsed registry. Provide a fresh
canonical per-form-factor value map for authoring consumers. Core Model and
capture declaration reuse that projection; legacy string representations remain
unchanged. Capture cannot overwrite a Figma-managed design comp.

## Consequences

Existing filesystem/fidelity code reads the same committed PNG without network
work. Source objects remain available to later pull/check operations and survive
unrelated authoring/capture edits. Parsing/projection tests must keep both views
consistent. No new external package or private persisted source vocabulary is
introduced beyond the object explicitly requested in #108.
