# Themed CLI scene exports

- **Status:** Live
- **Date:** 2026-12-14
- **Related:** #107, #113
- **Extends:** [Scene export](2026-12-12-scene-cli-export.md)

The plugin file/paste path needs the same resolved design tokens and geometry
already exposed by the core scene API. Add `--theme` and repeatable
`--mode AXIS=VALUE` to `export scene`, matching `render`. A mode implies theming;
omitted axes resolve to their contract defaults. Default exports stay neutral.
Both screens and shared widget documents receive the same requested modes and
retain the core API's token provenance. Filters, ordering, output identities and
per-file atomic writes keep their existing semantics.

Validate the full theme request before scene construction and destination writes.
Reject missing/unusable design contracts, malformed modes and unknown axes or
values with the current command name and a recovery step. Do not rely on core's
stale-app-mode fallback at this CLI boundary. Reuse existing render validation;
leave renderer defaults and the core API unchanged. No dependency or credential
is required. This enables token-bearing input; it does not implement a plugin
host, editor token binding, hosted compatibility or native fidelity acceptance.
