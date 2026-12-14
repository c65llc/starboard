# Native SVG save boundary verification

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #134

Two new host tests first failed because exportSvg was missing; all 45 Tauri host
tests pass after adding the adapter. They verify the exact root ID/basename/SVG
request, cancellation, malformed replies and preserved native error details.

The initial Rust tests failed to compile because the save/validation functions
did not exist. All seven focused Rust cases now pass against real temporary
files: basename validation, cancellation without writes, exact UTF-8 replacement,
refusal to overwrite a non-SVG file, missing filenames, preserved original IO
errors, and failed atomic replacement with cleanup and unchanged directories.
The desktop prerequisite build and web lint passed. No dependencies/locks, shared
shell files, generated sources or CI configuration changed.

The native save dialog itself was not opened in these headless tests. Windows
and Linux runtime/dialog behavior, VS Code/browser save ports, menu wiring, stale
request protection and rendered export acceptance remain unverified here. This
boundary does not complete #134 or its complete SVG command.

Codex review identified a missing application manifest/capability grant. A new
regression test resolves the actual generated ACL/capabilities with Tauri's IPC
RuntimeAuthority. It failed before the fix because export_svg was denied to the
local main window. The source manifest now generates allow-export-svg and the
default capability grants it only to that window; generated artifacts remain
ignored build output. The regression also requires denial to other windows and
remote origins. Interactive native dialog behavior still needs manual validation.
