---
id: explore-example
title: Explore the example project
status: shipped
entry: site.home
---

Open the bundled example, then compare its screens, flows and app map.

---

```starboard-flow
@site.home
  -> @app.open

@app.open
  -> @app.gallery

@app.gallery
  -> @app.screens

@app.screens
  -> @app.flows

@app.flows
  -> @app.flow-edit

@app.flow-edit
  -> @app.flow-walk

@app.flow-walk
  -> @app.map
```

---

1. Follow @site.home#editor to the browser editor.
2. Choose @app.open#example to open the example.
3. Open a screen from @app.gallery#screens and inspect its wireframe at @app.screens#wireframes.
4. Use the view switcher in @app.screens#toolbar to open Flows, then pick one from @app.flows#flow-list.
5. Choose @app.flow-edit#walk and follow @app.flow-walk#steps.
6. Use @app.flow-walk#map to open the project map and inspect @app.map#graph.
