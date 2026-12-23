# Flow editor verification

- **Date:** 2026-12-23
- **Spec:** ../specs/2026-12-23-flow-editor.md

| Behaviour | Checked by |
| --- | --- |
| Sections and the path language: read, print, convert, refuse in part | `internal/flows` tests |
| `starboard migrate flows`, and `--check` | `migrate_test.go`, `cmd/starboard` scripts |
| The edits the app makes, and renames that follow the path | `core/edit_flow_test.go` |
| The canvas: drag a screen, a dot, a card; the same from the keyboard | `flow-canvas.spec.ts`, `flow-layout.test.ts` |
| Steps: rows, regions, otherwise, reordering, a step the path does not visit | `flow-canvas.spec.ts`, `walkthrough-ui.spec.ts` |
| Description: formatting while typing, `@` completion, no lost letters | `flow-description.spec.ts` |
| Older flows: read, warned about, converted in place | `flow-canvas.spec.ts` |
| The strict content security policy, and axe, on every one of these | the same specs |
| Each flow's picture, and `flows.md` | `internal/render`, `internal/generate` tests |

Every flow in this repository, its examples and uijig.com's examples was
converted with the command and linted. The tutorials' and walkthroughs'
screenshots were replayed against the new app and looked at.

Not verified: the packaged desktop windows; the panel inside a running
VS Code beyond its own CI tests, where the description's editor was tried
only as a page under the panel's policy; a screen reader; and dragging by
touch.
