# Structured widget authoring

- **Status:** Active
- **Date:** 2026-12-11
- **Related:** #96, #81, c65llc/corten#9

## Problem and observed evidence

The current production UI places reusable widgets and previews them, but selecting
an instance part only says to edit its widget. No definition editor can be reached.
The Library → toolbar → Enter → toolbar/title reproduction has meaningful content,
no runtime console errors and no framework overlay. Core already supports canonical
`EditOp.widget` edits; widget SVG previews currently omit interactive region bounds.

## Design

A widget definition opens from an explicit keyboard-reachable Library action or its
instance-part Inspector hint. The editor reuses the existing canvas, region tree,
property controls, history toolbar and docked Inspector. It identifies the widget
separately from a screen, offers title/purpose/token-link fields, and edits its one
root and descendant region properties. The preview has no invented screen or device
frame. Back returns to screen editing. Existing chrome-library and shared
chrome-inspector-form rulings own the navigation and form treatment.

All definition writes use the existing validated edit/stat/write/conflict transaction.
Shared changes update every instance; instance label/link overrides, unrelated widgets
and base bytes survive. Undo/redo returns to the correct document and selection even
when a screen and widget have the same ID. Invalid single-root or cyclic definitions
must not be committed. Inherited widgets show their base origin and remain read-only.
No local shadowing, widget form-factor axes or private source fields are introduced.
Existing screen variants and instance overrides keep their canonical semantics.

## Public API

Add `core.RenderWidgetLayout(files, widgetID, theme) (Layout, error)` and the typed
worker method `renderWidgetLayout(files, widget, theme?): Promise<RenderLayout>`.
The SVG must be byte-identical to `RenderWidget`. Width/height include its existing
margin; root describes the single-root layout area; regions use canonical layout
paths and the same bounds as the SVG, including nested instances and list templates.
Unknown widgets and malformed projects retain actionable existing typed errors.
Existing RenderWidget behavior and output remain unchanged.

## Verification and limits

Test actual Go/WASM/worker parity and geometry before using it in the UI. Browser
coverage must exercise shared edits, preview, save/reopen, overrides and unrelated
content, invalid input, inherited read-only behavior, undo/redo, conflict protection,
keyboard access, axe and CSP. Dogfood the finished flow from Corten and update its
coverage matrix. Geometry support alone does not complete widget authoring or native
macOS/Android runtime acceptance. This work gives up new widget variation vocabulary;
unsupported environments remain a separate upstream design question.

A schema diagnostic identity must retain the violated requirement, not only its
rule/path: fixing a missing layout and deleting its title in one transaction is
a new failure even when both report at widgets.<id>. Normalize source-path/line
context and repair hints so moving an existing failure or changing contextual
suggestions still permits unrelated edits. Refusal must leave bytes, dirty state
and history callbacks unchanged.
