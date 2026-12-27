---
title: "comp-unreadable"
description: "A comp named in screens.yaml does not exist or is not an image or HTML file."
---

# comp-unreadable

## What it catches

A path in a screen's `comp` that does not exist, is a directory, or is not
an image (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`) or an HTML board
(`.html`, `.htm`). Like [screenshot-missing](../screenshot-missing/), this
is checked whatever the screen's status.

## Why it matters

A comp is the design a screen is built to match. Tools that compare the
build with it, and people reviewing a change, open the file `comp` names; a
comp that moved, or one kept outside the repository, cannot be compared
with anything, so drift from it goes unnoticed.

## How to fix

Commit the comp into the repository and point `comp` at it, or update the
path to where it is now. Export a design tool's board as an image or a
self-contained HTML file.

## Example

The comps moved into `docs/design/comps/`:

<!-- exists: docs/design/comps/timeline.png -->
<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.timeline:
    title: Timeline
    area: trip
    purpose: The trip's days in order, with each day's activities.
    presentation: root
    comp: design/timeline.png
```

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.timeline:
    title: Timeline
    area: trip
    purpose: The trip's days in order, with each day's activities.
    presentation: root
    comp: docs/design/comps/timeline.png
```
