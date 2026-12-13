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

Current-main/freeform-clipping integration passed at
36a91d66203e865813e134cfb3d1396c0d543155 on Node 24.18.0: full
make ci web-test site, all Go/race/coverage/lint/design/WASM checks,
CLI/WASM/full workspace builds, 39 core + 826 app + 53 extension units,
and 90 site browser cases. Subsequent parent/evidence updates change only
documentation. External design-tool import/export and native interactions are
not established here. Exact-head Codex and every current CI check remain required.


The justification-presence correction first made real neutral/themed/widget
outputs fail the old schema enum. The schema now accepts the empty-string
omitted value alongside existing explicit modes; actual authored row scenes
verify both omitted and start forms, and unknown justification remains rejected.
The reference explains the associated width-sharing distinction. Fresh full
gates and exact-head review are required for this schema update.


A temporary integration merge with the scalar-source API reproduced a real
schema failure: widget overrides leaked paramsSource. The scene producer now
projects only label, to and params, preserving the v1 boundary while the editor
model retains scalar metadata. A public Scene regression checks the normalized
values, absence of editor metadata and compiled-schema acceptance. The temporary
combined-source probe must pass before publication; full fresh schema/runtime
gates and exact-head cloud review remain required.
