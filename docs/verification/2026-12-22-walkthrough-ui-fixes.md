# Walkthrough UI fixes verification

- **Scope:** the Starboard findings of the December 2026 walkthrough review.

| Finding | Now | Checked by |
| --- | --- | --- |
| Properties were JSON and YAML with an Apply button each | A control for each property, saved when it is left | `inspector.test.ts`, `outliner-properties.spec.ts` |
| Typed interactions were lost on another selection | Kept until they can be saved, and included in unsaved-work warnings | `inspector.test.ts`, `outliner-properties.spec.ts` |
| An ordinary edit left generated pages stale | The `generate` op writes them in the same save, here and in VS Code | `core/edit_test.go`, `screens.spec.ts` |
| Wide wireframes were too small to read | Fitted, with a zoom shared by the editor, Walk through and Play | `naming-words.test.ts`, `walkthrough-ui.spec.ts` |
| The problems indicator changed the view | A panel over the view, its own findings first | `problems-panel.test.ts`, `walkthrough-ui.spec.ts` |
| Walk through highlighted the whole screen | The first region a step names; Leads to follows its link | `core/walkthrough_test.go`, `flow-walk.spec.ts` |
| A new flow was raw Markdown | A step list writes the steps and the diagram | `step-builder.test.ts`, `walkthrough-ui.spec.ts` |
| Dialogs asked for an ID first | Title first, and the ID follows it | `new-flow.spec.ts`, `new-screen.spec.ts`, `widget-lifecycle.spec.ts` |
| The app map opened cropped, with two rows of controls | Opens fitted, never below 50%; Focus is with the filters | `map-zoom.spec.ts` |

Not verified: the packaged macOS, Windows and Linux windows, and VoiceOver or
another screen reader with the new properties panel.
