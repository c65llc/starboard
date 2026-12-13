# Core scene document verification

Part of #106, after #147 and #148. Scene documents reuse the renderer's exact
geometry pass and paint decision, scoped regional styles and source paths.
Widget instances retain references and overrides rather than expanded children.

The new API regressions first failed compilation before implementation. Focused
tests pass for every example screen/form factor in neutral and themed modes,
byte-stable JSON, standalone/nested widgets, list templates/navigation,
inherited regional paint, proposed compact menus, clipped freeform positions,
and existing render error parity. Every new scene function has 100% statement
coverage; focused core lint passes with zero issues. The focused run's whole
core coverage is 22.3% because it deliberately runs only the scene tests; it is
not the full gate's coverage result.

Full `make ci web-test` passed at `184bf71`: race/coverage/lint/WASM vet,
design/examples/goldens; CLI/WASM/production builds, lint/type checks, and
39 core + 768 app + 51 extension units. All new scene functions retain 100%
statement coverage. Current-head Codex review and cloud CI remain pending.
Token provenance, JSON Schema, CLI/MCP/WASM/client integration and external
design-tool interaction belong to subsequent layers and are not verified here.
No dependencies or rendering baselines change; this layer does not close #106.
