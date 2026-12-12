# Scene layout mappings

Part of #106, following the paint foundation in #147. This internal mapping
layer does not expose scene JSON yet or close the issue.

Regression-first tests failed before the package existed. The mapping covers
all 33 current region kinds, with an explicit fallback note for static previews
and unknown future kinds. Separate tests preserve fractional grow weights,
fixed widths, explicit zero spacing, themed defaults and grid columns.
`go test ./internal/scene -coverprofile=…` passes with 100% statement coverage;
`golangci-lint run ./internal/scene/...` passes with zero issues.

Full local gate, production build and current-head cloud review/CI are pending.
No dependencies, rendering behavior, snapshots, user-facing commands or external
design-tool interactions are changed or verified by this internal layer.
