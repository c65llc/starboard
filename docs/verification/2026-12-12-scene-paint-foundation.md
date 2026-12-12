# Shared paint foundation

Part of #106. This layer extracts the existing box/text paint decision into
`Style.PaintForRegion`, used by the SVG renderer and available to the scene
exporter. It preserves neutral/themed finishes, proposed outlines and compact
menu status. It adds no dependency, schema, new rendering behavior or baseline.

The tests failed to compile before the API existed. Focused regressions now
compare helper output with actual widget SVG boxes for every current region kind,
both themes and both proposed states. Explicit expectations cover action fills
and text, cards/fields, media, chrome, popovers and header typography. Existing
goldens will be checked, not regenerated.

Pending: full local gate and existing golden suite, then Codex review and CI.
Scene JSON, core/bridge/CLI/MCP export and external design-tool validation are
subsequent layers; this refactor does not close #106.
