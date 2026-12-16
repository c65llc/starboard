---
id: "004"
title: Create a Starboard project
date: "2026-12-15"
status: open
---

# New Project command

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

File → New Project… and a start-sidebar New Project… button open one modal.
Use the existing dialog, field, button and notice styles. The Platforms field
starts with web and explains comma-separated platform names. The primary action
is Choose Empty Folder…; the native/browser picker supplies the destination.
Explain before the picker that the selected folder must contain no files.

Cancel closes without opening a picker. While a creation is pending, the action
shows Creating… and disables duplicate confirmation. Success opens the project's
Gallery using the normal open/history lifecycle. Errors retain their actionable
cause in the existing notice/dialog area and allow another folder choice. Focus
returns to the invoking control on cancellation; Escape and keyboard activation
follow existing dialog behavior. Unsupported read-only hosts offer no creation
control. Verify the actual rendered flow with zero axe/CSP violations.
