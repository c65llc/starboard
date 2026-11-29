---
title: renderMany
description: The core call that draws many wireframes from one load of the project.
---

The Go core (`core/`) is what the CLI, the web app (through WebAssembly) and
the desktop app share. The web client is `@c65llc/starboard-core`. This page
documents one of its calls, `renderMany`; it is not a reference to the
whole core API.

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
