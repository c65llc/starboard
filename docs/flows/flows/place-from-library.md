---
id: place-from-library
title: Place a widget from the library
status: shipped
entry: app.screens
---

In the screen editor the sidebar is a library, not a list of screens: the
project's widgets, those linked to the design system's tokens marked
Airframe, and the region kinds. A layout is a flow of regions, so an item
lands before, after or inside a region, where the drop indicator shows.

```mermaid
flowchart TD
  screens["@app.screens"] --> gallery["@app.gallery"]
  gallery --> screens
```

## Steps

1. Choose the screen in @app.screens#picker, or press Command-P and type its ID.
2. Search @app.screens#library for the widget, such as its name or Airframe.
3. Drag it onto @app.screens#wireframes until the drop indicator shows where it lands, then release; or press Enter to add it after the selected region.
4. Inspect the new instance in @app.screens#inspector, and undo with Command-Z if it is not wanted.
5. Browse every screen at once in @app.gallery#screens.
