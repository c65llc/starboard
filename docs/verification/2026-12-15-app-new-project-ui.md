# New Project UI verification

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

The flow under test is: start sidebar or File menu → New Project → platform
selection → choose an empty folder → canonical starter files → opened gallery.

Browser plugin not available; validation uses the repository's Playwright flow
under the production CSP at http://localhost:4283/app/. Visual evidence was
inspected at 1280 × 720 and 390 × 844. The latter is a responsive desktop-browser
viewport, not a claim of mobile filesystem capability.

| Check | Evidence |
|---|---|
| Page identity and meaningful content | Starboard title, start action, named dialog, created-project header and gallery |
| Framework overlay | None in the rendered checks |
| Console health | Page errors and relevant console errors/warnings collected |
| Screenshot inspection | Desktop/mobile dialog and opened gallery inspected; readable and unclipped |
| Interaction | Keyboard entry, platform validation, real OPFS handle writes, exact worker bytes, cancellation and focus return |
| Accessibility/CSP | axe 0 and CSP 0 in all exercised UI states |

Four Chromium acceptance cases cover creation, cancellation/validation, hidden
occupied destinations and a delayed actual WASM initialization. The last opens a
newer memory project before releasing the old worker call and proves the selected
destination remains empty. Browser handles use real filesystem APIs, with only
the external folder picker replaced by an origin-private handle.

Unavailable browser creation and existing SVG keyboard export passed in Chromium,
WebKit and Firefox. The SVG navigation test now follows the target's accessible
label through the added File item. Native store/menu tests run the real worker,
verify the complete plan handed to the native port, and reject an older creation
as soon as a newer folder picker starts, before its host loads.

Initial failing UI tests caught a missing entry, hint text contributing to the
input name and focus returning to a removed menu/body opener. Those were fixed.
Screenshots are outside the repository as starboard-134-new-project-dialog-desktop,
starboard-134-new-project-dialog-mobile and starboard-134-new-project-created PNGs.
The exact tested commit and complete gates belong in the PR evidence table.

Not verified: physically operating a packaged native picker, manual native menu
accelerators, other OS filesystems or actual mobile folder creation. The native
boundary's real temporary-folder and compiled ACL evidence is in its verification
doc. Other #134 desktop commands remain a separate stack.

Codex review found editor-local unsaved drafts were absent from the creation
guard. The mounted flow editor now registers its dirty signal, including rejected
saves. Store and rendered flow-editor regressions verify creation stays disabled
and refuses execution until the draft is saved.
