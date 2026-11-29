---
title: Core render calls
description: The core calls that draw many wireframes from one load, and a wireframe with each region's bounds.
---

The Go core (`core/`) is what the CLI, the web app (through WebAssembly) and
the desktop app share. The web client is `@c65llc/starboard-core`. This page
documents two of its calls, `renderMany` and `renderLayout`; it is not a
reference to the whole core API.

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
