# Design scene delivery

- **Status:** Active
- **Spec:** ../specs/2026-12-12-design-scene.md
- **Related:** #106

1. Extract and regression-test the renderer's paint decision without changing SVG
   bytes. This independently mergeable refactor is the first review layer.
2. Add complete layout mappings and explicit preview fallbacks, independently
   tested against the registry of every current kind.
3. Add versioned core scene types and schema, with public API tests against
   actual example geometry and resolved styles.
4. Add WASM/client/VS Code exposure, then CLI/MCP export and reference docs in
   focused layers. #106 remains in progress until every layer is merged.
5. Run each layer's full gates and current-head Codex review, merge bottom-up,
   and record remaining external design-tool verification honestly.

Use hand-chained PRs if local stack tooling cannot represent this checkout's
unrelated historical `main`; preserve that local history rather than rewriting it.
Heavy local gates use the coordinator introduced for #139 and do not overlap
another browser/performance run.
