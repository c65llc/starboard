---
id: "001"
title: Reusable widget creation and safe removal
date: "2026-12-13"
status: open
---

## Observations

The actual Corten outline-row definition previews and edits in the existing UI,
but has no create/remove definition actions. The complete-source reproduction
reported zero runtime/generated-stale errors. Creation is being implemented via
the current core operations, native dialog and shared history. Preview retains
the selected appearance/density context. Native candidate preview is the prerequisite layer; creation and safe removal follow.

## Remaining review

Preview and creation pass the full browser/native gates. Actual-Corten memory-only
preview/create/save/reopen preserves unrelated source; generic browser fixtures also
prove placement and shared text edits. Removal/reference refusal now passes browser/native gates and actual-Corten
memory-only save/reopen, exact Undo/Redo and WCAG checks. Corten native runtime
propagation, complete parameter controls and broader environment QA remain
unverified. This
pass stays open and the new create-widget flow remains proposed.
