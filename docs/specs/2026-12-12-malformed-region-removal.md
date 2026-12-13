# Remove a malformed layout entry

- **Status:** Active
- **Date:** 2026-12-12
- **Related:** #96, #137

## Problem

Partial models now retain malformed array positions so later region paths target the
correct source. The definition editor can select such an entry and exposes Remove,
but the existing core resolver refuses a scalar at the final indexed path. The UI
therefore offers a repair it cannot perform.

## Decision and API

The existing `removeRegion` operation accepts a malformed entry at a canonical,
existing final array index. Its ancestors and containing region/navigation array
must still resolve normally. Set, insertion and movement retain their current shape
requirements. No source vocabulary, platform axis or public operation is added.
This applies to screen layouts, form-factor overrides and widget definitions in all
hosts. The parser's original diagnostics remain visible until the entry is removed.

Resolution keeps the original requested path in typed errors. Out-of-range indices,
non-indexed paths and traversal through malformed ancestors remain errors. Removing
an entry preserves all neighboring source content. The authoring transaction still
refuses a newly invalid result, including removing a widget's only valid root.

## Verification and tradeoff

Write failing public API tests before implementation. Replay removal through the
real WASM authoring transaction; retain strict-path counterexamples. Run full local
Go and web gates. The dependent definition-editor browser case proves selection,
editing, save/reopen and removal. Native Corten runtime propagation is outside this
source-authoring repair. This permits deletion of malformed source entries, giving
up the old restriction that every removable entry must already be a mapping.
