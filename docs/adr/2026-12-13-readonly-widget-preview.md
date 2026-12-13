# Read-only candidate widget preview

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #197, #96, c65llc/corten#9

## Context

The browser can render proposed files, while the VS Code host correctly replaces
page-supplied files with its authoritative workspace read. A new unsaved widget
cannot be previewed through the existing native renderWidget call. The actual
native regression failed before adding a candidate-preview operation.

## Decision

Keep authoritative reads and existing write approval unchanged. Add one checked,
read-only previewWidget operation carrying canonical edit operations, a widget ID
and the existing optional theme. One pure helper validates the candidate and
renders its in-memory files in both adapters. The native host returns SVG and
never registers its candidate with EditLog. Test rejection of a later attempted
write of those exact candidate files.

## Consequences

A small additive native RPC and adapter method need maintenance and parity tests.
This gives up arbitrary page-file rendering and requires another host round trip,
while retaining workspace authority, original errors and environment context.
No Go API, source schema, dependencies or ordinary write semantics change.
