# Design scene delivery

- **Status:** Active
- **Spec:** ../specs/2026-12-12-design-scene.md
- **Related:** #106

1. Share existing renderer paint without changing SVG bytes (#147).
2. Map every layout kind with explicit preview fallbacks (#148).
3. Expose versioned renderer-backed core scene trees (#149).
4. Validate token sources and distinguish direct bindings from derived finishes.
5. Integrate provenance/selected modes into core documents and add the schema,
   splitting further if the combined layer is too large for review.
6. Add WASM/client/VS Code exposure, then CLI/MCP export and reference docs in
   focused layers. #106 remains in progress until every layer is merged.
7. Run each layer's full gates and current-head Codex review, merge bottom-up,
   and record remaining external design-tool verification honestly.

Use hand-chained PRs if local stack tooling cannot represent this checkout's
unrelated historical `main`; preserve that local history rather than rewriting it.
Heavy local gates use the coordinator introduced for #139 and do not overlap
another browser/performance run.

The schema layer validates real example scene output and malformed consumer
payloads, then publishes through the existing embedded CLI and website schema
paths. It follows the token-helper and core-provenance layers without folding
those unreviewed changes into the earlier core API PR.

Worker exposure adds strict scene/widgetScene calls to the existing bridge and
shared typed client, with real-WASM result-shape, geometry, theme and error tests.
The complete StarboardCore interface requires its VS Code proxy in the same
buildable layer. Its read-only facade therefore ships with strict argument,
forged-file and unsaved native-panel coverage alongside the typed worker calls.
