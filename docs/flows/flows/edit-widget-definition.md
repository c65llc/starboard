---
id: edit-widget-definition
title: Edit a shared widget definition
status: shipped
entry: app.screens
---

```mermaid
flowchart TD
  screens["@app.screens"] --> definition["@app.widgets"]
  definition --> screens
```

## Steps

1. Select a widget in @app.screens#library and choose its Edit definition action;
   an expanded instance part also offers the same action in the Inspector.
2. Edit shared title, purpose and token ownership in @app.widgets#inspector.
3. Select a definition region in @app.widgets#definition or its tree and edit its
   supported properties. Existing instance overrides remain explicit.
4. In @app.widgets#definition, preview appearance and density without changing source. Inherited definitions
   show their base origin, preview and disabled property controls.
5. Return with @app.widgets#back and inspect instances. Undo or redo returns to the
   definition and selected region. Invalid edits preserve the previous source.
