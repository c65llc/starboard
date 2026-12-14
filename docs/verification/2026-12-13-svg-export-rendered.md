# Rendered SVG export acceptance

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #134

All 15 cases passed: five actual browser flows each on Chromium, WebKit and
Firefox. Downloads match the real Node core's SVG byte for byte, including UTF-8,
for the selected screen/tablet/dark theme and complete local/inherited widgets.
The inherited fixture uses the actual base-source digest; no checksum bypass is
introduced. Keyboard opening, initial menu focus, arrow navigation and Enter
invoke the export. Gallery views have no eligible export command. Sources and
undo availability stay unchanged.

A real folder-input view-only host exports a widget's pending edit with the
expected current-source SVG while disk files and the pending-download indicator
remain intact. A controlled browser URL-allocation refusal surfaces its original
cause and next step without a download or project write. A held SDK render call
is released to the actual worker after navigating away and back; its real late
reply triggers no download and replaces no notice. Every case requires axe zero,
CSP zero, no console/page errors and no Vite error overlay.

The Chromium menu screenshot was visually inspected. It is an ignored test
artifact, not a pixel baseline. Playwright's pinned WebKit screenshot preparer
injects a `body {}` stylesheet to synchronize animations even with caret
preservation; that artifact helper itself violates the deployed CSP. Visual
artifact capture is therefore Chromium-only. Every functional case and its
unchanged CSP/axe/console assertions still runs on all three browsers.

The comparison worker stays open until its render promise settles. Keyboard
input waits for the menu's observable initial focus, then asserts export focus.
No assertion, CSP, retry, timeout, capability, dependency or lockfile was relaxed.

Not verified: VS Code SVG save dialog support, interactive native dialogs,
Windows/Linux GUI sessions or Corten. Native save/ACL boundary tests are in the
preceding layer. This completes local browser acceptance for this SVG flow only;
#134 remains open for host completion and the other five command groups. The full
local/CI lanes and fresh exact-head Codex review remain required before merge.
