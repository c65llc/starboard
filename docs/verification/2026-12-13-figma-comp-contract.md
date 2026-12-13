# Figma comp contract verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #108

Registry, public model/edit/reopen and capture regressions failed before source
objects were supported. A schema consumer test then failed because the new
reference was not rooted at the document definitions; fixing the placement made
all focused Go cases pass. The property parser rejected the object before its
implementation and accepts valid mixed mappings afterward. Workspace typecheck
passes. No dependency, lockfile, generated artifact or CI configuration changed.

The contract preserves frame URL, committed PNG and opaque version through
parse, format and model/edit round trips. Offline consumers continue receiving
the normalized local path. Capture preserves managed PNGs and source metadata
while adding other form-factor declarations. Source-object fields and portable
PNG paths are validated at registry/property/schema boundaries.

Not verified in this layer: Figma URL identity validation, HTTP requests, tokens,
remote versions, image scaling, cache behavior, pull/check commands, Gantry
fixture-PNG fidelity acceptance, or the optional authenticated workflow. Those
are planned separately; #108 remains open. Full local gate results must be
recorded with the tested source before publication.
