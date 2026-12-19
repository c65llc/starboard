---
id: "006"
title: Complete screen and widget property controls
date: "2026-12-19"
status: open
---

# Complete screen and widget property controls

- **Related:** #81, #96

Use More screen properties for the authored form-factor list. The existing
platform tabs continue to show the available layouts and their shared/override
state. Add state visibility, interactions and transition token fields to More
region properties alongside existing structured controls. Preserve the existing
explicit Apply action and validation notice. With a widget instance selected,
show its authored overrides and the effective inherited values; clearing an
optional override returns to the definition. Inherited widget definitions remain
inspectable through the existing read-only route. The current canvas and tree,
keyboard interaction, source editor, undo/redo and save transaction serve all
these edits.
