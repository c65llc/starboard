---
title: "position-outside-freeform"
description: "A region has a fixed position but is not a child of a freeform."
---

# position-outside-freeform

## What it catches

A region with a `position` (fixed `x` and `y` coordinates) whose parent is
not a `freeform`: a region at the top of a layout, a list's `item`, or a
child of any other container.

## Why it matters

Every other container lays its children out in flow: a stack, a row, a
grid. Fixed coordinates there would fight the flow, so the region would be
drawn in one place and read as being in another. A `freeform` is the one
container that places its children where they say, so fixed positioning
stays explicit and contained. This is a correctness rule: it is always an
error.

## How to fix

Put the region in a `freeform`, or remove its `position` and let its
container place it.

## Example

The badge is placed at fixed coordinates inside a `section`:

<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.cover:
    title: Cover
    area: trip
    presentation: root
    layout:
      - region: cover
        kind: section
        children:
          - {region: photo, kind: media, label: Cover photo}
          - {region: badge, kind: text, label: New, position: {x: 12, y: 12}}
```

Make the parent a `freeform`, which places its children where they say:

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.cover:
    title: Cover
    area: trip
    presentation: root
    layout:
      - region: cover
        kind: freeform
        children:
          - region: photo
            kind: media
            label: Cover photo
            position:
              x: 0
              y: 0
              width: 320
              height: 160
          - {region: badge, kind: text, label: New, position: {x: 12, y: 12}}
```
