# Scene token helper verification

Part of #106, after #149. This internal layer prepares validated token sources
and distinguishes literal paint-role bindings from derived finishes, contrast
choices and font/length transformations. It does not yet change scene JSON.
ResolveModes exposes the renderer's existing canonical mode selection.

The mode and provenance tests first failed before their APIs existed. Tests now
cover canonical defaults, missing/invalid regional picks, invalid selected-mode
values, stale-mode fallback, neutral styles, direct and derived finishes,
contrast-selected action inks, explicit zero spacing, collapsed previews and
source deduplication. Every direct paint binding is compared with its actual
resolved token value across every registered kind and proposed state.
All new helper functions have 100% coverage; focused lint passes.

Full `make ci web-test` passed at `7e6c62e`, including full production
builds, race/coverage/lint/WASM/design/examples/goldens and 39 core + 768 app +
51 extension units. The new scene helper and ResolveModes functions retain
100% coverage. A focused PR and current-head review/CI remain pending. Core integration,
JSON Schema, host facades and external design-tool interactions follow in later
layers; this internal helper does not close #106. No dependencies change.

Current-head Codex review found that regional spacing/text-size sources disagreed
with render.Restyle, which preserves project dimensions. A composition regression
failed first for valid, invalid and missing regional picks. RoleTokens now retains
project sources for those two roles while regional paint sources still apply;
an invalid project dimension remains unbound. The regression compares actual
Restyle dimensions and the reported gap/padding/label/name-size sources.

Current-main integration passed at 1cf751a9d136a1e1806745245c76272bd82217cc
with Node 24.18.0: full make ci web-test, including Go/race/coverage/lint,
CLI/WASM/production/workspace builds and 39 core + 826 app + 53 extension units.
The tested source includes current main c0f63da and its paint, driver and widget
foundation. Following parent/evidence commits change documentation only. The
regional-dimension correction remains covered against actual Restyle behavior.
Design-tool bindings remain unverified. Fresh exact-head Codex review, resolved
threads and every current CI check remain required before merge.
