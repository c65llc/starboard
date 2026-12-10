---
id: chrome-library
noun: The screen editor's library
status: ruled
owner: system
cells:
  web: "In the screen editor the sidebar is a component library, not a list of screens: a search field (Command-F) over collapsible, counted sections of the project's widgets (those linked to the design system's tokens badged Airframe) and the region kinds grouped as Layout, Navigation, Content and Controls. An item is dragged onto the canvas, landing before, after or inside a region as the drop indicator shows, or added with Enter after the selection. Screens are switched from the screen picker in the subbar (Command-P), which also offers New screen."
assertions:
  - kind: ui-test
    ref: "the screen editor's sidebar is a searchable component library, and screens are switched from the picker"
    platform: web
---

The library on @screen:app.screens takes the place of the screen list and the palette strip above the canvas; the gallery stays the way to browse every screen at once.
