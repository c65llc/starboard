---
title: Core render calls
description: The core calls that draw many wireframes from one load, a wireframe with each region's bounds, and the edit op that moves a region into another list.
---

The Go core (`core/`) is what the CLI, the web app (through WebAssembly) and
the desktop app share. The web client is `@c65llc/starboard-core`. This page
documents three of its calls, `renderMany`, `renderLayout` and the edit op
`moveRegionTo`; it is not a reference to the whole core API.

## renderMany

Draws many wireframes from one load of the project. Go:
`RenderMany(f Files, reqs []RenderReq) ([]RenderResult, error)`; TypeScript:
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
`RenderLayout(f Files, screenID, formFactor string) (Layout, error)`;
TypeScript: `core.renderLayout(files, screen, formFactor)`. It has `render`'s
errors, and an empty `formFactor` is the screen's first.

The result is `{svg, width, height, root, regions}`. `svg` is
byte-for-byte what `render` returns, and `width` and `height` are its size.
`root` is the area the layout is laid out in, and `regions` has one box per
region, in the layout's tree order (a region before its children). A box is
`{path, x, y, w, h, axis, shown}`:

- `path` is the region's YAML path, such as `layout[2].children[0]`, or
  `layouts.web-wide[0]` for a form factor's own layout.
- `x`, `y`, `w` and `h` are in the SVG's own coordinates. A box drawn
  partly past the clipped body is cut to it. A list's `item` box is its
  first drawn copy.
- `axis` is `"column"` for a column or section, `"row"` for a row or bar,
  and `""` for every other kind.
- A child's box can extend past its parent's box, because the renderer lets
  children overflow a parent too short for them; no box extends past the
  layout `root`. The pinned bar and tabs are never cut.
- `shown` is false when the region is clipped away entirely; its rect is
  then zero.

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
