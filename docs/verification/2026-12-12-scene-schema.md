# Scene schema verification

- **Date:** 2026-12-12
- **Related:** #106

The new core tests first failed because `schema.Get("scene")` returned false.
CLI usage/table tests then failed on the missing scene argument. After the
implementation, focused core, schema, CLI and reference tests passed.

Every example scene in the existing neutral/themed geometry test now validates
against the compiled schema. Separate tests cover neutral/themed widget output
and reject unsupported versions, missing arrays, unknown fields, negative width,
null children, invalid layout modes and ambiguous or empty direct token sources.
The schema uses the existing JSON Schema validator dependency. Existing Get tests
verify its published ID and defensive byte copy. Website sync/check now includes
the scene alongside config and screens, and the reference test checks every
schema property is documented.

Full-gate results must be recorded with their tested commit in the review before
publication. This layer adds a schema and its existing publication path; CLI
scene export, MCP/worker bindings and real design-tool imports remain unverified
and belong to later layers. It does not close #106.
