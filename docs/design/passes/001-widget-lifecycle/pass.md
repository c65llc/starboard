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

Full browser/native gates, actual-Corten create/place/edit/reopen preservation,
removal/reference refusal and native runtime propagation remain unverified. This
pass stays open and the new create-widget flow remains proposed.
