# Core scene provenance verification

Part of #106, after the validated token helper layer. Documents now expose
actual resolved mode selections and usable token bindings for the background
and each region. The renderer and scene share one parsed design contract;
ordinary descendants reuse their parent's validated sources until restyled.

New regressions failed compilation before mode/binding fields existed. Tests
cover defaults, stale-mode fallback, neutral/missing-contract output, inherited
and missing regional picks, collapsed child styles and standalone widgets.
The full core/scene/design suites pass; new scene/style functions retain 100%
statement coverage. Focused lint passes. Whole core coverage is 98.8%, with
pre-existing uncovered code outside the new scene functions.

Full `make ci web-test` passed at `3c86bda`: race/coverage/lint/WASM vet,
design/examples/goldens, CLI/WASM/production builds, lint/type checks and all
39 core + 768 app + 51 extension units. A focused PR and current-head review/CI
remain pending.
Schema, host facades and external design-tool interactions are not verified by
this layer. No dependencies or rendering baselines change; #106 remains open.

Current-main and freeform-clipping integration passed at
a0ff9b8ce750d83593aebb61114797bb5ef8e65e with Node 24.18.0: full
make ci web-test site, including all Go/race/coverage/lint/WASM/design checks,
CLI/WASM/workspace/production builds, 39 core + 826 app + 53 extension units,
and all 90 website browser cases. This evidence update changes documentation
only. Native/design-tool variable binding and the remaining worker/CLI/MCP
consumers remain unverified by this layer; exact-head review and all CI are
required before merge.
