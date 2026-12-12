# Scene layout mappings

Part of #106, following the paint foundation in #147. This internal mapping
layer does not expose scene JSON yet or close the issue.

Regression-first tests failed before the package existed. The mapping covers
all 33 current region kinds, with an explicit fallback note for static previews
and unknown future kinds. Separate tests preserve parent-relative fractional widths,
fixed widths, explicit zero spacing, themed defaults and grid columns.
`go test ./internal/scene -coverprofile=…` passes with 100% statement coverage;
`golangci-lint run ./internal/scene/...` passes with zero issues.

Full `make ci web-test` passed at `7b8f2ae`: Go race/coverage/lint/WASM
vet, design/examples/goldens; CLI/WASM/production builds, lint/type checks,
and 39 core + 768 app + 51 extension units. New mapping statement coverage
remains 100%. Current-head Codex review and cloud CI are pending.
No dependencies, rendering behavior, snapshots, user-facing commands or external
design-tool interactions are changed or verified by this internal layer.

Codex identified fractions were incorrectly labelled grow weights. A real
WidgetBoxes mixed-row regression failed before the correction: two thirds
plus an auto child, and a third plus fixed pixels plus auto. Width intent now
retains a distinct `fraction` mode; adapters preserve its parent-relative
meaning and resolved bounds. All mapping tests pass with 100% coverage.
