---
id: create-widget
title: Create a shared widget definition
status: proposed
entry: app.screens
---

---

```starboard-flow
@app.screens
  #library -> @app.widgets

@app.widgets
  -> @app.screens
```

---

1. In @app.screens#library or @app.widgets#library choose New widget.
2. From @app.screens#library enter an unused project-owned widget ID, title and optional purpose in the
   browser-native dialog. Existing base definitions cannot be shadowed.
3. In the dialog opened from @app.screens#library preview the single-root starter without changing source. Correct named invalid
   inputs; Escape cancels and returns focus without creating a definition.
4. Create through the validated source transaction and inspect the shared result
   in @app.widgets#definition. Add regions and edit properties in its Inspector.
5. Place instances from @app.screens#library, retain explicit overrides, and undo/redo or
   save/reopen the shared definition without changing unrelated platform layouts.
