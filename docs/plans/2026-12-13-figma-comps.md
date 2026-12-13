# Figma comp-source delivery

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #108

1. Contract layer: failing-first registry/core/schema/property/capture tests;
   preserve source metadata and legacy normalized file paths, protect managed
   comps from capture and metadata loss when another form factor is declared.
2. Offline URL/rule layer: strict Figma identity parsing, diagnostics, rule page,
   self-test and example. Keep lint entirely offline and errors credential-safe.
3. Transport layers: bounded authenticated metadata/geometry/image clients with
   injectable transports, version pinning, fake-server fixtures, redaction and
   redirect/SSRF refusal. Separate metadata/check from image export if needed to
   keep each review focused. Decide scale/resampling details before that layer.
4. Application/CLI layers: deterministic pull/check plans, source/digest cache,
   confined writes, stale-snapshot refusal, selectors and actionable output.
5. Integration layer: fixture-PNG Gantry fidelity evidence, docs and the optional
   FIGMA_TOKEN workflow step explicitly requested in #108. No production E2E.

Use one native stack of focused, independently buildable PRs. Only the final
accepted layer may finish #108. Run full make ci and path-appropriate web/site/
native gates; report exact tested commits, clean Codex review and every current CI
check before merging. Preserve all budgets, deadlines and capability guards.
