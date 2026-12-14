# Live VS Code SVG panel verification

- **Status:** Focused native bridge verified; full exact-head gates required before publication
- **Date:** 2026-12-13
- **Related:** #134

Before implementation, five real VS Code 1.105 panel cases failed and the four
host-producer consumers failed. The focused native panel suite now passes all
29 cases, including eight SVG cases. It uses the actual core, extension IPC,
editor buffers and workspace filesystem; only the trusted save-dialog choice is
scripted through the existing Commands UI port. Cases cover arbitrary SVG refusal,
exact screen and complete-widget bytes at the selected destination, unchanged
project sources during export, a real dirty destination buffer and unchanged disk,
reread invalidation, invalidation while the authoritative read is pending, and
invalidation during the dialog even when files are identical.

The panel captures its invalidation generation before async source reads and
records only current screen/widget renders. Reread, project invalidation,
authorized source-write attempts and disposal clear both pending receipts and
claimed grants. The host capability validates messages before posting and accepts
only saved/cancelled booleans, preserving the extension's original failure detail.
Forty focused producer/authorization/dialog/message consumers pass; workspace
lint/types pass. The final exact-head full build, browser and all-eight-suite
native results are recorded in PR evidence before publication.

No dependencies, locks, shared shell files, generated source, CI configuration,
timeout, retry, assertion or capability guard was relaxed. The host save capability and backend enforcement are activated in the same
layer; the actual embed menu follows separately.

Not verified: automated clicking of this command inside the native webview,
interactive save dialogs, remote provider UI, filesystem aliases/external-writer
locking or Corten. Browser menu-to-download acceptance belongs to the already
verified browser layer; this record proves the real extension bridge and files.
The remaining five CLI command groups in #134 remain required independent work.

The additional case first proved an actual dirty file could be overwritten when
the chosen URI changed path casing. The fixed native suite preserves the dirty
buffer and both aliases' original disk bytes. A hard link makes that same-file
case portable on case-sensitive runners; no platform case is skipped. Fixture
cleanup uses the existing noninteractive revert/close command so a save conflict
cannot mask the original failure.

The final Node save change touches no browser app, core or dependency source.
The earlier complete browser run at 20567afbb29d2e72e7a48c26a4bc2cb608980b5a
passed 552 correctness and eight performance cases. Browser source equivalence
is asserted; the new head runs make ci build wasm web-test vscode-test, including
all eight native suites. PR evidence records each command's actual tested SHA.
