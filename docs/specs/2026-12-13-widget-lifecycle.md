# Reusable widget lifecycle authoring

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #197, #96, #81, c65llc/corten#9

## Observed gap

The production editor at 76a753a opens the complete Corten f189a1f source and
previews outline-row with editable metadata. There are no create/remove definition
controls. The healthy snapshot includes generated SVGs; no runtime/generated-stale
errors occur. Existing core addWidget/removeWidget operations already own canonical
source edits, ID/base restrictions and diagnostic generation.

## Design

The existing component library offers New widget in both screen and definition
views, including an empty library. A browser-native dialog contains labelled ID,
title and optional purpose inputs. It creates one valid editable row root with a
text child, using existing project vocabulary and the normal definition editor for
all subsequent region/property changes. If required starter kinds are unavailable,
explain which kinds to enable rather than create invalid source. The normal core
validation owns ID syntax and prevents local/base collisions.

Preview validates the draft through the same dry-edit/lint boundary and renders
the proposed widget without writing. Create uses the existing validated queued
edit/write/conflict/history transaction, opens the definition and makes its preview
available in the library. Invalid input, preview or write errors preserve the form
and original cause with a next step. Cancellation writes nothing. A late preview
cannot overwrite newer fields/project state; a late create cannot navigate a newer
project. Escape closes an idle dialog, focus returns to its opener, and active writes
retain ownership until completion. No CSS overlay or replacement focus trap.

Removal is a separate layer: the project-owned definition offers Remove definition.
Use a native confirmation naming the definition and its consequences. Never silently
remove screen/widget references or break inherited definitions. Referenced widgets
are refused with guidance to remove their instances first. Core diagnostics remain
the final guard if source changes during confirmation. Undo/redo restores the correct
widget/document selection. Existing instance overrides, imported bases, unrelated
sources, screen form-factor variants and history remain intact. Definition rows stay
inspectable when no canvas exists; region placement still requires a target. History
stores origin/destination routes independently of selection for screenless projects.
Deleting the last definition keeps the canonical empty widgets mapping; undoing its
creation restores the original source, including an originally absent mapping.

This extends chrome-library's explicit actions and existing inspector/dialog forms.
It introduces no widget-specific variation vocabulary, shadowing, dependency or core
API. It gives up automatic cascading deletion: explicit instance removal protects
shared consumers and can precede definition removal.

## Acceptance and evidence

Browser tests through the real WASM worker cover preview/no-write, create, instance
placement/shared edits, save/reopen, undo/redo, duplicate/base/invalid IDs, empty title,
cancel/Escape/focus, failed/conflicting writes, stale preview/project changes, CSP
and axe. Safe removal adds reference refusal and restoration tests. Run full local
Go/design, production web/browser and native extension gates, with exact source
commits recorded. Dogfood actual Corten sources and preserve native contract/token
output unless intentionally changed. Native macOS/Android runtime propagation is
claimed only after separate running-app evidence; general component/environment
coverage remains open.

## Native candidate preview boundary

The existing VS Code renderer replaces page-supplied files with its authoritative
workspace read. Rendering the page's proposed new-widget files therefore cannot
preview an unsaved definition. Keep that trust boundary intact. Add one read-only
AuthoringCore method `previewWidget(files, ops, widget, theme?): Promise<string>`
and matching checked native message. The browser adapter and extension reuse one
pure validator/renderer helper. The extension applies candidate operations to its
own read in memory, renders that candidate, and returns SVG only. It never adds
candidate files to EditLog or grants a write. Existing edit/write approvals and
original validation/rendering causes remain unchanged. Theme is the existing
bounded appearance/density context; no new source vocabulary or dependencies.

Tests must refuse malformed files, operation arrays, widget identity and themes;
ignore forged page files; preserve unsaved buffers and disk; retain existing
shared validation; and reject a write of the exact preview candidate. The first
layer exposes this prerequisite only, without claiming the creation UI shipped.
