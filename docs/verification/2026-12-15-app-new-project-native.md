# New Project native boundary verification

- **Status:** Live
- **Date:** 2026-12-15
- **Related:** #134

Rust tests use real temporary folders for exact UTF-8 writes, empty/hidden entry
refusals, Git metadata refusal, invalid and oversized plans, existing-destination
protection and original I/O errors with partial-creation recovery. The compiled
Tauri RuntimeAuthority test verifies the command is callable only by the local
main window; it failed until manifest/capability registration was added.

TypeScript adapter tests cover registered-root replies, cancellation, malformed
responses and native refusals. The initial typecheck failed on the missing
creation port before its implementation. Runtime tests use the shared FIFO gate.

Not verified here: manually operating a packaged native folder dialog, the app
New Project form, project-session lifecycle or all OS-specific filesystem behavior.
Parent-link swaps follow the existing confine module's documented external-writer
race policy; final destinations use create_new and are never replaced. An I/O
failure can leave partial files and the error explicitly asks to inspect them.
Config is created last. Native registration and Recent behavior reuse Desktop.open;
no root is registered until creation succeeds.
