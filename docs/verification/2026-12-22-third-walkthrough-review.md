# Third walkthrough review verification

- **Scope:** the Starboard findings of the third walkthrough review, and
  deleting a flow in the app.

| Finding | Now | Checked by |
| --- | --- | --- |
| Desktop: an unsaved field edit blocked adding regions | The draft is saved first, each its own step to undo | `history.test.ts`, `studio-screens.spec.ts` |
| The app map opened cropped, and could not be read at Fit | Areas wrap into rows to the shape of the box | `map-grid.test.ts`, `map-zoom.spec.ts` |
| A flow's ID could be edited, always into an error | Read only, with a way back when it is wrong | `new-flow.spec.ts` |
| A duplicate region name was saved, then reported | Refused in the field; renaming a region is one edit its links follow | `core/edit_rename_test.go`, `inspector.test.ts` |
| A misspelt transition, a hidden region and an override's removal said nothing | Each says what it is, and an override's removal asks first | `inspector.test.ts`, `screens-logic.test.ts` |
| Play kept the first screen in the header and the address | Both follow the prototype | `play.spec.ts` |
| Steps and diagram drifted apart, and the steps read badly | The preview offers to add what is missing; steps are sentences | `step-builder.test.ts`, `walkthrough-ui.spec.ts` |
| A link to a record opened the gallery after the project was read | Opening a project keeps the link that was followed | `arrival.test.ts`, `theme.spec.ts` |
| Wireframe labels were cut where there was room | They use the room they have | the goldens in `internal/render/testdata` |
| A flow could not be deleted in the app | **Delete flow…**, once git is known to have the file; Undo brings it back | `core/edit_test.go`, `git-saved.test.ts`, `delete-flow.test.ts`, `walkthrough-ui.spec.ts`, the desktop app's `cargo test` |

Generated wireframes change with the label fix, so a project's
`generated/` pages are stale until `starboard generate`, or the first edit
in the app, writes them again.

Not verified: the packaged macOS and Windows windows, a screen reader, and
**Delete flow…** in a linked worktree on Windows.
