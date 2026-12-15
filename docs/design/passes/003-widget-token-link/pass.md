---
id: "003"
title: Library widget token link
date: "2026-12-14"
status: open
---

# Library token-link action

- **Status:** Live
- **Date:** 2026-12-14
- **Related:** #134

Keep the Library tree's placement and keyboard behavior. Beside its existing
selected-widget definition action, show **Link to Tokens** only when the selected
owned widget has a Not linked badge. A button outside the tree keeps Enter on a
tree item reserved for placement and lets Tab reach the linking action.

The existing project notice reports completion or the original error and recovery.
The button reports Linking… while pending and prevents duplicate requests. On
success the existing model moves the widget into the Airframe group and removes
the linking action. Undo restores the original declarations/picks and the action.
No new dialog, route or independent save mechanism is introduced.
