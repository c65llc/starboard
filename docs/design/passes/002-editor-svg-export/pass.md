---
id: "002"
title: Editor SVG export entry
date: "2026-12-13"
status: open
---

# Editor SVG export entry

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #134

Use the existing header's start group: a compact File button before the project
name opens one Export Wireframe SVG item. Reuse existing project-menu/menu styles
and the app's reactive export command, preserving shared shell files. The item is
disabled without a supported target or while saving. Keyboard opening focuses
the item; Escape closes and returns focus to File; outside clicks dismiss it.

Validation includes consumer keyboard/disabled-state tests and a real editor
webview click through the existing test-only fixed-action harness. No browser
download fallback is offered inside the editor.
