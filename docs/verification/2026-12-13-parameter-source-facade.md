# Parameter source facade verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #143, #96, #81

The failing-first public model regression observed missing `paramsSource` on
regions, navigation items, widget definitions, instances and instance replacements.
The additive implementation retains the existing normalized `params` map and
represents source values as opaque YAML scalar literals transported as JSON
strings. Regression cases distinguish integer, boolean and quoted string values,
a large integer above JavaScript's exact-integer range, a fractional source,
non-finite YAML numeric data, a timestamp and a multiline string. Inherited widget
and explicit layout-override cases exercise the public JSON model.

The focused Go core/registry/bridge suite passed in the combined development
worktree. Standalone committed-source full gates and real-worker coverage remain
pending and must be recorded with their tested SHA before publication/merge.
The source-edit transport is a dependent layer; it is not part of this facade
commit. Browser/native parameter controls, preview/save/reopen/reset, host
propagation and hosted Penpot validation have not been verified by this layer.

The first full gate passed Go checks and 39 of 40 real-worker cases, then refused
the unchanged raw WASM cap: 8,441,210 bytes at 9b415c9, above 8,388,608.
The source emitter now uses YAML's existing short tags instead of linking URL
escaping for tags. Scalar semantics and all size/compression assertions remain
unchanged; the corrected committed build and full gates must pass before merge.

At 6c48eee, the complete Go/race/coverage/lint/build/design/WASM-vet gate and
workspace lint/build/unit gate passed on Node 24.18.0: 40 real-worker/core,
826 app and 53 extension cases. The corrected raw WASM is 8,342,575 bytes;
the unchanged raw/compressed limits and exact-decompression assertion passed.
The combined invocation then refused occupied localhost:4173 before starting
browser cases. Remaining browser/native/site checks use the supported validated
STARBOARD_E2E_PORT override; the existing server and refusal guard are preserved.


Integration onto the final scene consumers preserves the strict scene v1 output.
Exhaustive TypeScript DTO field checks first failed because scene set/navigation
types inherited the editor-only paramsSource field. Their types now explicitly
project the versioned scene fields; real-worker regressions also assert that
model metadata remains present while scene override/navigation output omits it.
The earlier combined Go/schema red-green proves the producer projection. Fresh
full gates and exact-head review remain required for the integrated source.


Codex found that URI tags were emitted as plain tag text. Public-model and
registry regressions first failed for URI, escaped-percent/space/angle-bracket,
Unicode and non-shorthand YAML-schema tags. Non-shorthand tags now use escaped
verbatim syntax; compact built-in tags keep their existing form. A real-worker
case checks the wire literal. This metadata repair does not change the existing
formatter's refusal of unsupported custom tags during authoring. Fresh gates and
exact-head review are required before resolving the finding.
