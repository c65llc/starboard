# Selective comp capture verification

- **Status:** Live; validation in progress
- **Related:** #108

`go test ./internal/cli ./cmd/starboard -count=1` passes after the fix.
The initial public CLI regression failed because `--local-comps-only` was unknown.
Mixed provider/local fixtures assert successful local PNG declaration, preserved
provider bytes and structured source/version, including `--no-run`. Missing
provider screenshots remain failures. Existing ownership regressions now also
exercise the new mode for direct/physical alias collisions, including owners
outside the selected screen; those remain failures before destructive writes.
Ordinary `--comps` refusal tests remain intact. `--pass` fails before capture.

Not verified: authenticated Figma refresh, hosted workflow execution, or rendered
baseline fidelity. Screenshot commands are test doubles writing fixture PNGs;
no screenshot baseline is regenerated. The workflow consumer is a later layer.
