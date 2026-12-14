# Penpot scene plugin

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #113, #111, #112, #106

## Contract

The web/penpot-plugin workspace package consumes version 1 SceneDocument JSON
from the public core contract, as one document or the CLI's ordered array. It
creates area pages and screen/form-factor boards using resolved renderer geometry.
Region names and stable source identity are stored in plugin data. Flex, grid,
wrap, clipping, insets and absolute placement retain their authored intent; static
paint and direct token provenance remain distinct. Widget definitions become
library components and references become instances. Unsupported required features
fail before writes with the missing capability and a recovery step.

Input is untrusted. Bound UTF-8 bytes, collection length, nesting and object count
before recursive schema validation. Reject unknown fields, unsupported versions,
invalid numeric/layout/token data and repeated drawing identities before any host
operation. Validate against the existing scene schema without reimplementing it.
Build-time compilation produces static validation code; no runtime compilation,
network schema loading, credential or SDK dependency is needed.

The pure `planSceneInput(text)` API validates the complete input before returning
ordered document plans. Document and region identities use source IDs and named
ancestry, never sibling indices. Plans retain renderer bounds, parent-relative
coordinates, hidden/collapsed descendants, template items, paint, token provenance
and widget references. Flex direction, grid columns and resolved content insets
are mapped without rounding or recomputing renderer layout. Duplicate named
identities, missing container insets and unrepresentable relative coordinates
fail with a recovery step before any host
operation; older scenes can be re-exported with the current CLI.

Redraw matches only this plugin's stored source identities. The preview lists
creates, updates and removals before applying. Preserve unrelated designer layers;
never delete them through a parent replacement. In-flight previews carry request
identity so later input invalidates earlier results. Export selection emits the
outline contract consumed by #115. UI uses escaped text and fixed host messages.

## Delivery and evidence

Deliver a deliberate stack: bounded schema input; geometry/layout planning;
Penpot 2.20.0 host/component/token adapters; reconciliation and removal preview;
plugin UI/manifest and selection outline export; actual Docker acceptance. Each
layer builds and passes its local gate before publication. Only the complete
plugin may claim #113.

Test real CLI scenes for every examples/ project against the schema. The full
plugin must reproduce rendered board bounds within 1px, redraw without removing a
designer's extra layer, and persist token/component relationships in the actual
local Docker editor. Permissions are restricted to content/library read and write
as actually used. The accepted #112 contract targets pinned local Docker 2.20.0;
hosted compatibility is deferred and must not be inferred from local results.
