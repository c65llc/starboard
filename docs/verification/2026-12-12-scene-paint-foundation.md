# Shared paint foundation

Part of #106. This layer extracts the existing box/text paint decision into
`Style.PaintForRegion`, used by the SVG renderer and available to the scene
exporter. It preserves neutral/themed finishes, proposed outlines and compact
menu status. It adds no dependency, schema, new rendering behavior or baseline.

The tests failed to compile before the API existed. Focused regressions now
compare helper output with actual widget SVG boxes for every current region kind,
both themes and both proposed states. Explicit expectations cover action fills
and text, cards/fields, media, chrome, popovers and header typography. Existing
SVG goldens pass unchanged.

`make ci` passed at source `f35052a`: race tests, coverage, lint, formatting,
actionlint, WASM vet, design and example checks. The new helper has 100%
statement coverage. `make web-test` also passed: CLI/WASM builds, lint/type
checks, production builds and 39 core + 768 app + 51 extension tests.
No local browser suite or native desktop interaction was run for this
behavior-preserving paint extraction. Current-head Codex review and CI are
required before merging.
Scene JSON, core/bridge/CLI/MCP export and external design-tool validation are
subsequent layers; this refactor does not close #106.
