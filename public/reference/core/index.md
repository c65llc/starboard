---
title: "Core render calls"
description: "The core calls that draw many wireframes from one load, a wireframe with each region's bounds, and the edit op that moves a region into another list."
---

# Core render calls

The Go core (`core/`) is what the CLI, the web app (through WebAssembly) and
the desktop app share. The web client is `@c65llc/starboard-core`. This page
documents three of its calls, `renderMany`, `renderLayout` and the edit op
`moveRegionTo`, and the `theme` argument every render call takes; it is not a
reference to the whole core API.

## theme

`render`, `renderMany` and `renderLayout` take an optional `theme`:
`{modes: {axis: value}}`. Go: a final `theme *Theme` argument
(`Theme{Modes map[string]string}`); TypeScript: a last, optional argument,
`renderMany(files, reqs, theme?)`, `render(files, screen, formFactor, region?, theme?)`
and `renderLayout(files, screen, formFactor, theme?)`, where `theme` is `{modes}`.
`walkthrough` takes the same optional `theme` as its 4th argument:
`walkthrough(files, flow, formFactor, theme?)`, and in Go a final `theme *Theme`.
(On the bridge's wire it is a `theme` property beside the other arguments.) Without one (nil, or absent) the wireframe is the neutral
grey-box one, byte for byte what it always was.

With one, the wireframe is drawn in the linked design system's token values:
colours, font, text size, gap, padding and region corner radii. Region kinds,
nesting, order, stroke widths and the frame's outline do not change. Colours
are `#RRGGBB`, or `#RRGGBBAA` below full opacity. `modes` picks a value for
each mode axis of the design system's contract; an axis it omits takes its
base, and so does an axis or value the contract does not have, so a stale
choice never breaks rendering. A theme on a project with no `design:`, or with
one whose contract cannot be read, renders neutral, with no error; lint says
what is wrong.

A role whose token cannot be used stays neutral on its own: the rest of the
theme still applies. `renderMany` draws every request in the one theme.

## renderMany

Draws many wireframes from one load of the project. Go:
`RenderMany(f Files, reqs []RenderReq, theme *Theme) ([]RenderResult, error)`;
TypeScript:
`core.renderMany(files, [{ screen, formFactor }])`. Use it instead of a
`render` call per screen when drawing a screen list, such as thumbnails.

Each request is `{screen, formFactor}`; an empty `formFactor` is the screen's
first, as `render` chooses. Each result is
`{screen, formFactor, svg, error}`, in request order, and its `svg` is
byte-for-byte what `render` returns for that request.

A screen that cannot be drawn does not fail the call: its result has `error`
(the message `render` would return) and an empty `svg`, and the other
requests still draw. The call fails only when the project itself cannot load.

## renderLayout

Draws one wireframe and says where each region landed. Go:
`RenderLayout(f Files, screenID, formFactor string, theme *Theme) (Layout, error)`;
TypeScript: `core.renderLayout(files, screen, formFactor, theme?)`. It has `render`'s
errors, and an empty `formFactor` is the screen's first.

The result is `{svg, width, height, root, regions, surface}`. `svg` is
byte-for-byte what `render` returns for the same theme, and `width` and
`height` are its size. `surface` is the colour the wireframe is filled with
(`#ffffff` when neutral; always lower case), for a canvas drawn over it to choose colours that
show.
`root` is the area the layout is laid out in, and `regions` has one box per
region, in the layout's tree order (a region before its children). A box is
`{path, x, y, w, h, axis, shown}`:

- `path` is the region's YAML path, such as `layout[2].children[0]`, or
  `layouts.web-wide[0]` for a form factor's own layout.
- `x`, `y`, `w` and `h` are in the SVG's own coordinates. A box drawn
  partly past the clipped body is cut to it. A list's `item` box is its
  first drawn copy.
- `axis` is the direction a container lays its children out in: `"column"`
  (column, section, card, sidebar, scroll, overlay, accordion, disclosure,
  popover, freeform), `"row"` (row, bar, footer, split, carousel, tab-group) or
  `"grid"`, in lines that wrap (grid, wrap); `""` for a kind that holds no
  children. A closed accordion section's and an unselected tab's box is its
  strip; what they hold is not drawn (`shown` false).
- A child's box can extend past its parent's box, because the renderer lets
  children overflow a parent too short for them; no box extends past the
  layout `root`. The pinned bar and tabs are never cut.
- `shown` is false when the region is clipped away entirely; its rect is
  then zero.

## Scene and WidgetScene (Go)

`Scene(files, screenID, formFactor, theme)` and
`WidgetScene(files, widgetID, theme)` return `(SceneDocument, error)`. Empty
form factors and errors follow `RenderLayout`; widget errors follow
`RenderWidget`. For example, `Scene(files, "trip.timeline", "phone", nil)`
returns the neutral phone scene.

The versioned document includes identity, dimensions, surface, root and an
ordered region tree with source paths, renderer bounds, resolved paint and
layout intent. Hidden regions retain their authored metadata and positions.
Widget instances retain their ID and `set` overrides instead of inline copies.
`modes` reports actual selected contract axes, including base fallback.
Document `bindings.surface` and each region's `bindings` name usable token
sources. A binding is `{sources, direct}`: direct paint bindings have one source;
derived finishes and transformed/clamped sizes retain their resolved values.
Neutral scenes have empty mode/binding maps. Schema, CLI/MCP and TypeScript
exposure are tracked in [#106](https://github.com/c65llc/starboard/issues/106).

## moveRegionTo

An edit op that moves a region into another list; `moveRegion` only reorders
within one. In `core.edit(files, ops)` it is
`{op: "moveRegionTo", screen, path, to, index}`: the region at `path` goes
into the list `to` names, at `index`. The node moves as it is, with its
comments.

`to` is written as `insertRegion`'s `path` is: `""` is the screen's top-level
layout, `layouts.<formFactor>` is a form factor's own top level, and anything
else is the `children` of the region at `to`, made when it has none.

`index` counts in the destination list with the moved region already taken
out, so it runs from 0 to the list's length. Moving `A` in `[A, B, C]` to
index 2 gives `[B, C, A]`, even when `to` is the region's own list.

The op is refused, and nothing changes, when:

- `path` is a list's `item` or a nav item (`ErrBadPath`).
- `to` is a region whose kind cannot hold children (`ErrBadEdit`).
- `to` is `path` or lies inside it: a region cannot move into itself
  (`ErrBadEdit`).
- `to` and `path` are in different layouts, the default layout and an
  override or two overrides: a region moves within one layout (`ErrBadEdit`).
- `index` is out of range (`ErrBadEdit`).

Because a refusal leaves no change, an edit with a single `moveRegionTo`
doubles as a dry run: the web app calls it before a drop to learn whether
core would refuse, and shows the error's message as is.

## Rulings

`model` has `rulings` when a `gantry.yaml` beside `starboard.yaml` names a
folder of rulings and one of them cites a screen. Each has the ruling's `id`,
`noun` and `status`, and `cites`: the screens it names in `@screen:` references,
each with the regions it names. Retired and superseded rulings are left out, as
is a record that does not read. `scope` names `gantry.yaml` and walks that
folder, so a host that reads by scope supplies both; its `optional` lists them,
as a project still opens when one of them cannot be read. Starboard never writes
them, and its lint does not check them.

## Parameter source values

`model` keeps `params` as navigation text for regions, navigation items and widget
instance `set` fields. Its optional `paramsSource` map gives each accepted
parameter as one YAML scalar literal, preserving its tag and lexical value.
Use these opaque literals when constructing source-valued editor changes; do not
coerce them through JavaScript numbers. For example, numeric `20`, boolean `true`
and string `"20"` keep different source literals, and `9007199254740993` stays
exact. Expanded instances, instance replacements, inherited definitions and
explicit form-factor layouts retain the same metadata. An absent parameter map
omits `paramsSource`; rejected keys or non-scalar/null parameter values never
appear in it. Existing `params` callers retain their navigation behavior. Scene v1 output keeps its narrower contract: region, navigation and widget-set records do not expose editor-only `paramsSource`.

### Source-valued edits

For `set` or `insertRegion`, `valueSource` supplies exactly one YAML value instead
of a non-null JSON `value`. For example:

```ts
const count = region.paramsSource?.["count"];
if (count !== undefined) {
  await core.edit(files, [{
    op: "set", screen: "plans.home", path: "layout[0]", key: "params",
    valueSource: `{count: ${count}, enabled: true}`,
  }]);
}
```

Use the ordinary validated edit/write transaction after this pure call. A source
`null` removes a set key, including the existing removal of a cleared link's
parameters. Empty or malformed values, multiple documents, anchors, aliases,
merge keys, unsupported operations and conflicting value representations return
`ErrBadEdit` (a rejected promise on the worker) without a partial result. Existing
base/instance guards, formatting and lint still apply. Source values do not grant
permission to write invalid parameter names, nested/null parameters or parameters
without a link. Existing JSON-valued operations keep their behavior.

## scene and widgetScene

The typed browser and Node worker clients expose
`core.scene(files, screen, formFactor, theme?)` and
`core.widgetScene(files, widget, theme?)`, returning `Promise<SceneDocument>`.
An empty form factor chooses the screen's first. Arguments and actionable
rejections follow the corresponding render calls; extra theme fields are refused.
Go uses `Scene` and `WidgetScene` with the same final `*Theme` argument.
See [Design scene JSON](../design-scene/) for resolved geometry, layout intent,
shared widget references, actual modes and direct versus derived token bindings.
