# Widget editor target verification

- **Related:** #96
- **Scope:** Shared canvas document targeting; standalone widget routing and definition forms remain in the next layer.

The canvas now uses explicit screen or widget targets. Same-ID documents keep separate drawings, pending gestures and selections. Widget insertions preserve their single root and refusals explain how to proceed. Existing screen operations retain their scope.

## Evidence

- Targeted regression tests: 41 passed, including same-ID switching, late drawing responses, widget-scoped inline edits and moves, and visible single-root insertion refusal. Tests failed before their implementation.
- `make ci`: passed, including Go race/coverage and strict design validation.
- `CI=1 make web-e2e`: passed, including full web build, unit tests and the complete browser correctness/performance suites. Existing capability skips are unchanged.
- The full build caught two test callback return types; fixed before the passing complete run.

## Not verified

There is no user-facing widget definition route in this layer. Definition metadata forms, library entry points, cross-route undo navigation, inherited read-only presentation and real save/reopen authoring belong to the next layer. No macOS or Android runtime propagation is claimed here.
