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

Codex identified collapsed accordion/inactive-tab strips use the parent's paint,
not the child's kind finish or regional style. A regression first reproduced
the mismatch against actual SVG rectangles in neutral and themed output. Both
renderer and scene now share PaintForCollapsedRegion, and scene nodes explicitly
mark collapsed previews with absolute layout intent. Focused regressions/lint
pass; every new scene and paint function retains 100% statement coverage.

A neutral widget/screen regression also showed raw authored style picks leaked
token names even though the neutral renderer ignores them. The initial scene
API now omits that redundant raw-style field; resolved paint remains available,
and the later provenance layer will emit only validated token sources.

CI site-checking found the reference linked an unpublished planning path. The
existing link checker reproduced the broken public URL before the correction;
the reference now links the GitHub tracking issue. Full Go/site gates are
required before publishing this documentation correction.

Current-main integration passed at f3255060ba9b35f22a19add9029eed6e82c46385
with Node 24.18.0: full make ci web-test, including Go/race/coverage/lint,
CLI/WASM/production/workspace builds and 39 core + 826 app + 53 extension units.
The head includes merged paint, driver and widget-foundation changes. Subsequent
parent/evidence updates change documentation only. Prior site/browser evidence
retains its original tested source; this run does not imply fresh browser/native
or external design-tool coverage. Exact-head Codex and all CI remain mandatory.
