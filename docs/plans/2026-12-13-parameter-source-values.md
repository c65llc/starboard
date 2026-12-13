# Preserve parameter scalar values

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #143, #96, #81

1. Establish failing public Go and bridge tests: distinguish numeric, boolean and
   quoted string parameters without changing normalized navigation output. Cover
   inherited definitions, navigation items and widget-instance replacements.
2. Preserve scalar nodes in the internal registry and expose canonical scalar
   literals through optional public `paramsSource` maps.
3. Commit the source facade as the first focused layer. In a dependent branch,
   test source-valued edits red first, then parse exactly one safe YAML document
   and reuse existing edit application. Test failures are atomic and existing
   JSON-value calls remain compatible, including null removal.
4. Add worker types/tests, API documentation and qualified verification. Run the
   full local gate, workspace build/tests and relevant browser/native checks.
5. Publish the facade and source-edit transport as two focused layers, obtain exact-head Codex review and all CI.
6. In a third dependent branch, preserve source literals in subtree serialization
   and source-valued structured properties, including authoritative no-write validation.
7. Establish exact scalar draft handling in a fourth focused layer, with pure
   regression tests for names, links, source tags and large values.
8. Add dedicated region controls and browser acceptance in a fifth focused layer.
   This keeps the complete UI change within focused review sizes.
   Exercise preview/save/reopen/reset, invalid input without writes, override
   semantics and accessibility/CSP. Merge reviewed layers in dependency order.

Do not infer hosted Penpot acceptance or complete widget authoring from this API.
