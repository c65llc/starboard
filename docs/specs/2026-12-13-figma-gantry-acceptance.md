# Pulled Figma PNGs through real Gantry fidelity

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

Exercise the actual Starboard command parser/controller with its trusted recorded
HTTPS provider fixture and confined on-disk project. Invoke a separately supplied
real Gantry executable over that same project; do not import Gantry private APIs
or add a Go module dependency. The fixture must prove a pulled PNG matches captured
evidence, a changed PNG produces one fidelity drift, and a fresh pull restores the
match after the changed digest invalidates cache reuse. Registry source bytes must
remain unchanged through all consumer operations and the recovery pull.

The integration lane is explicit (`gantryintegration` build tag), takes an absolute
STARBOARD_GANTRY_ACCEPTANCE_BINARY path, and fails with setup instructions when it
is missing or invalid. It never skips, installs tools, accesses a live account or
relaxes production URL/SSRF restrictions. Gantry subprocesses receive no Figma or
GitHub credential environment and use an isolated temporary Git configuration.
The provided consumer is a test input, not a new production dependency/version pin.

All existing default Go tests remain required; run this separate cross-tool lane
as well before publishing the acceptance layer. Its Make target must be usable on
a headless CI runner with a prepared executable. Record exact tested consumer
module provenance and result, distinguishing manual lane execution from cloud CI.
The optional authenticated comps workflow remains a separate later layer.
