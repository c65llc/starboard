---
id: play-prototype
title: Try the screens as a prototype
status: shipped
entry: app.screens
---

**Goal:** see how the screens feel in use, each change moving the way the
design system says, before anything is built.

---

```starboard-flow
@app.screens
  #play -> @app.play

@app.play
  #edit -> @app.screens
```

---

1. Open a screen in @app.screens and choose @app.screens#play.
2. Click a region on @app.play#stage, or an entry in @app.play#actions, to follow it.
3. Use @app.play#controls to go back, restart, or reduce motion.
4. Choose @app.play#edit to return to the screen's editor.
