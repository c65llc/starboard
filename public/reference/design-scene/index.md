---
title: "Design scene JSON"
description: "The version 1 resolved scene format for design-tool adapters, including geometry, layout and token provenance."
---

# Design scene JSON

The Go calls `core.Scene(files, screenID, formFactor, theme)` and
`core.WidgetScene(files, widgetID, theme)` return a version 1 design scene.
Errors match the corresponding render calls. A nil theme produces neutral
resolved paint with empty token bindings. See [Core calls](../core/) for theme
selection and [layout](../../guides/layout/) for authored intent.

`starboard schema scene` prints the embedded draft 2020-12 schema without a
project or network. Its published identifier is
`https://starboard.uijig.com/schema/v1/scene.json`. This schema is for output
JSON, rather than authored YAML. Browser and Node clients expose
`core.scene(files, screen, formFactor, theme?)` and
`core.widgetScene(files, widget, theme?)`. The VS Code panel uses the same calls
against its editor-owned project. [CLI scene export](../cli/#starboard-export-scene)
prints a stable neutral collection or writes individual documents. The read-only
[MCP scene tool](../mcp/#starboard_scene_get) returns one screen or widget with
optional theme selection. Complete acceptance remains tracked in
[#106](https://github.com/c65llc/starboard/issues/106).

## Document and source identity

`version` is exactly 1. Either `screen` or `widget` identifies the source;
the other is an empty string. `formFactor`, `title`, `area` and `presentation`
retain the selected screen's metadata; widget documents leave screen-only
fields empty. `width` and `height` include renderer chrome and margins.
`surface` is the resolved background. `root` and each region's `bounds`
contain `path`, `x`, `y`, `w`, `h`, `axis` and `shown`. Coordinates are pixels
in the renderer's space. Hidden content keeps `shown: false`; do not invent
geometry for it. Negative positions may be valid; dimensions are nonnegative.

`regions` retains authored order. Each region has `name`, `kind`, `label`,
`to`, `requires`, `status`, `platformNote`, canonical source `path`, source
`line`, and `isCollapsed`. Optional `params` preserve navigation arguments.
`children` and navigation `items` are arrays, including when empty. A list's
`item` and `empty` state are nullable. Navigation entries retain `label`, `to`,
`params`, `requires`, `status`, `path` and `line`; an empty state has `label`.
A widget reference uses `widget` plus its `set` overrides (`label`, `to`,
`params`), with no inlined `children` or `item` definition. Optional authored
`position` carries `x`, `y` and optional `width` and `height`.

## Layout and paint

`layout` contains `mode` (vertical, horizontal, grid or none), `wrap`, `clip`,
`columns`, `padding`, `gap`, `align`, `justify`, `width` and a fallback `note`.
`justify` is an empty string when omitted. Preserve that value: explicit
`start` sizes eligible horizontal leaf children to their content, while the
omitted default shares remaining width. `align` defaults to `stretch`, which
the renderer treats identically to omission.

Width has `mode` and `value`: auto/0, fixed/positive pixels, or fraction/a
positive parent-relative fraction no greater than 1. A fraction is not a
normalized grow weight. Resolved bounds remain authoritative for captions,
clipping, margins, static previews and renderer-specific details; symmetric
padding alone does not reproduce all child positions.

`paint` contains resolved `surface`, `fill`, `stroke`, `label`, `name`, `font`,
`nameFont`, `textSize`, `nameSize`, `radius`, `centered`, `weight` and `dashed`.
An empty stroke or fill can represent a finish without that painted element.
Adapters preserve these values when no direct token binding is possible.

## Token provenance

`modes` contains actual selected mode values, including defaults for stale
choices. Document and region `bindings` map property paths to `sources` and
`direct`. Sources are nonempty unique token names. A direct binding has exactly
one source; derived paint keeps its contributing sources with `direct: false`
and uses the resolved value. Empty binding maps are valid. These describe
validated tokens, not raw style strings. A binding never authorizes fetching
an arbitrary URL or reading a credential.

Unknown members or unsupported versions fail this version's schema. Structural
validation does not verify links, source existence, render equivalence or token
availability in a separate design application.

The layout's `insets` object gives `top`, `right`, `bottom` and `left` offsets in renderer units,
including the caption strip and explicit region padding. `layout.padding` keeps
the authored scalar spacing intent. Insets describe the content rectangle before
kind-specific strips, dots or dividers; use resolved bounds and fallback notes
for those static previews. Collapsed regions have zero insets. New documents
include insets; schema v1 also accepts earlier documents without this field.
