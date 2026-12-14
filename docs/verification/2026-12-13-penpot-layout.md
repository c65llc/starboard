# Penpot pure drawing-plan verification

- **Status:** Public consumers verified; exact full gate required before publication
- **Date:** 2026-12-13
- **Related:** #113

The public consumer suite first failed because the planner API did not exist.
All fourteen input/planning cases now pass, with 100% authored lines, branches
and functions in both modules. Static generated schema code is excluded from
that percentage but exercised through the public API.

Every examples/ project's actual CLI scene output is planned in authored order.
Tests reconstruct global coordinates from parent-relative bounds within 1e-9,
retain exact dimensions and source metadata, and preserve flex/grid intent,
caption insets, explicit placement, widget references and direct/derived token
provenance. Hidden/collapsed descendants and template identities survive. Sibling
insertion preserves identities; duplicates and missing container insets fail
before returning any plan. Fresh calls own independent data.

A further failing-first consumer assertion exposed lost renderer-bound metadata.
Plans now retain the full original bounds, including own visibility and axis,
alongside effective visibility and relative geometry. This allows downstream
reconciliation to distinguish authored visibility from a collapsed ancestor.

No dependency, lock, generated source, CI, timeout, retry or assertion relaxation.
The exact full build/workspace gate and tested SHA belong in PR evidence before
publication. Not verified: Penpot SDK writes, actual editor bounds/screenshots,
token/component persistence, redraw/removal, UI or hosted compatibility. Those
remain required subsequent layers; this pure plan does not complete #113.

A finite-input regression first returned an infinite relative coordinate when
opposite-sign values near the numeric limit were subtracted. Both axes now fail
with an actionable ScenePlanError instead of producing an invalid drawing plan.
The schema and valid renderer geometry remain unchanged; all fourteen consumers
retain 100% authored-module lines, branches and functions.
