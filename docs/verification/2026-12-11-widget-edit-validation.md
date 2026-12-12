# Widget edit validation

- **Related:** #96
- **Scope:** Authoring save and dry-run transactions; definition navigation/forms follow separately.

Widget authoring now compares the canonical edit diagnostics with a fresh lint of the same queued source snapshot. Newly introduced errors refuse the whole transaction before app files, dirty state, history or extension write grants change. Existing errors remain editable and new warnings remain visible. Diagnostic identity includes rule and source path; counts distinguish additional identical errors. Formatter-only line moves and changed contextual suggestions do not block a save.

The shared application helper is used by browser/desktop saves and canvas dry runs. The VS Code extension also applies it against its own authoritative read before registering an edit as writable. The low-level core transformation API and source-repair paths retain their existing semantics.

## Observed verification

- Regression tests first reproduced six invalid-write paths. The validation, state and proxy suites pass, including unchanged bytes, existing-error repair, warning promotion, duplicate errors and a late response after another project opened.
- Real WASM regression coverage reproduced a false refusal when adding a valid widget changed the suggestions of an unrelated `widget-unknown` error. Matching source identity instead of message text fixes it.
- Workspace lint/typecheck passes. Strict TypeScript caught an erasable-syntax restriction and an inferred test operation type before integration; both were corrected.
- Real VS Code 1.105.0 panel suite: 17 passed. A new test exercises cyclic and multi-root definitions through real core and rejects both edit and dry-run requests, then proves their raw canonical files have no write grant. Editor buffers and disk remain unchanged. Existing valid widget geometry and screen write/history/conflict tests still pass.

## Not verified

This layer does not yet expose the widget definition form or demonstrate an end-user definition save/reopen flow. Cross-route history, inherited-widget presentation, Corten dogfood and native macOS/Android runtime propagation remain open. It does not add widget environment axes or change existing screen edit policy.
