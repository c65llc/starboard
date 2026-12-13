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

Current-main integration passed at 2de5e1823a50d93e7dc884c767842907796f180f
with Node 24.18.0: full make ci web-test, including Go/race/coverage/lint,
CLI/WASM/production/workspace builds and 39 core + 826 app + 53 extension units.
The head includes merged paint #147, shared drivers #158 and widget foundation
#126 from main c0f63da. This evidence update is documentation only; fresh
current-head Codex review, resolved threads and every CI check remain required.
No new local browser/native/design-tool acceptance is inferred from unit gates.

Codex freeform-clipping follow-up: a failing-first regression confirmed an
off-interior positioned child is hidden by the renderer while the exported
layout intent incorrectly said clip=false. Freeform now keeps mode=none and
marks its interior clipped, with an absolute-placement fallback note. All-kind
and renderer-composition tests cover the correction. A fresh full gate and
current-head Codex review are required before resolving the finding.


Justification-presence review correction: actual row geometry differs when
justification is omitted versus explicitly start: auto-width action/primary-action/
card leaves share remaining width in the first case and hug content in the second.
The failing-first regression reproduced identical exported start intent despite
those different widths. Layout intent now preserves omitted justification as an
empty string. Explicit values are unchanged. Renderer alignment checks treat
omitted and stretch identically, so that existing resolved default is retained.
Fresh full gates, schema/type propagation and exact-head review remain required.
