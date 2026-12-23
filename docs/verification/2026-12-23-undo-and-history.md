# Undo and History verification

- **Date:** 2026-12-23
- **Spec:** ../specs/2026-12-23-undo-and-history.md

| Behaviour | Checked by |
| --- | --- |
| Undo in every view, back 100 changes; a step stops only at a file it touches that changed since | `undo-steps.test.ts`, `history.test.ts`, `state.test.ts`, `shell.spec.ts` |
| A file the app made is deleted only while it holds what the app wrote | `host-fsaccess.test.ts`, `host-readonly.test.ts`, the desktop app's `cargo test` |
| **Delete flow…** needs git to hold the flow's file | `git-saved.test.ts`, `delete-flow.test.ts` |
| History lists saves, agents' and other programs' changes | `file-history.test.ts`, `history-panel.test.ts`, tarmac's `history` tests |
| Restore shows the differences, the later changes it replaces and any new errors, and is itself undone | `history-panel.test.ts`, `desktop-edit.test.ts` |
| History is pruned at 30 days and 200 MB, and never stops a save | tarmac's `history` tests |
| What git has of each file, and its versions | tarmac's `kept` tests, `history-panel.test.ts` |

The desktop app was also built and driven on Linux, in a project outside git
and then in it: an insert undone and redone from the keyboard, an outside
change stopping an undo and shown in History, a version restored through the
preview and that restore undone, the Edit menu naming the step, the set-up
notice going once the project was in git, and a flow's versions in git.

Not verified: the packaged macOS and Windows windows, including their Edit
menus; History's files on a full or read-only disk; a screen reader; and the
VS Code panel inside a running VS Code, whose git answers are tested against
a stand-in for its Git extension.
