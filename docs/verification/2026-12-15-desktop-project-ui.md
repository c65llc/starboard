# Desktop project command UI verification

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

Target flow: Project menu → Capture Screens, Base, or Set Up Agent Skills →
fixed native action → escaped output and same-session refresh. Base updates and
skills installation require a successful preview of the exact current settings
and file snapshot. Pending application writes and editor-local drafts prevent
execution. Other host types do not advertise native execution.

Browser plugin is unavailable; rendered checks use the repository's Playwright
flow and production CSP at http://localhost:4284/app/. A disposable memory-backed
native-port fixture exercises actual menu, dialog, controller and state code. It
has no access to a registered native root. This is paired with actual bundled-CLI
and compiled Tauri ACL/authorization tests in the lower stack layers; the fixture
does not establish packaged native dialog behavior.

| Check | Evidence |
|---|---|
| Identity and meaningful content | Starboard project gallery, named Capture/Base/Skills dialogs and output |
| Framework overlay | None in the rendered checks |
| Console | Relevant errors/warnings and page errors collected; zero |
| Interaction | Keyboard menu entry, cancellation, busy Escape guard, focus return, status/fetch/vendor/update, preview binding and skills installation |
| Accessibility/CSP | axe 0 and CSP 0 in exercised states |
| Responsive inspection | Skills preview inspected at 1280 × 720 and 390 × 844; readable and unclipped |
| Failure handling | Original diagnostics, exit code, truncation, cancellation and recovery advice retained as escaped text |

Ten focused cases passed across Chromium and WebKit. Initial tests exposed focus
restoration to the body, which was fixed. Keyboard acceptance now waits for the
menu's initial focus before selecting a later entry. State/controller regressions
also preserve both a cancellation-bridge failure and the original command failure.
Screenshots remain outside the repository as starboard-134-command-skills-desktop
and starboard-134-command-skills-mobile PNGs. Final full gates and exact tested
commit belong in the PR evidence table.

Not verified: physically operating a packaged native confirmation, native menu
accelerators, Windows/Linux process supervision on this Mac, or actually running
project code through a packaged GUI. Real native runner tests execute a disposable
capture.command and skills install; Go CLI integration tests exercise local Git
base status/fetch/vendor/update. Detached daemons are not a sandbox-containment
claim. Advanced CLI capture flags and symbolic Git refs remain CLI-only options.

Long-diagnostic regressions preserve the original retained stderr, bound the
summary, and verify no horizontal dialog overflow at desktop and narrow widths.
Both Chromium and WebKit run the check with console, CSP and accessibility guards.
