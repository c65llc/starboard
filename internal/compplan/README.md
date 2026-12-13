# Comp export planning

This pure internal package chooses one sufficient Figma image export scale for
all selected targets in a file. It uses only Go's standard library and has no
configuration, infrastructure dependency or installation step beyond the module.

Call `ExportScale` with frame bounds and configured target pixel dimensions.
The largest width/height ratio wins, subject to scale 0.01–4 and a conservative
32-million-pixel cap for every frame at the chosen scale. `PlanningError` names
the settings to fix. Inputs remain unchanged; no image is resized or fetched.

Run `go test -race ./internal/compplan` from the repository root. The package's
consumer tests cover exact limits, mixed targets and invalid/overflowing geometry.

`BuildBatches` validates all selected comps before network work and groups them
by canonical file identity. It deduplicates node IDs, sorts files/targets, rejects
ambiguous PNG destinations and preserves authored values and input order in the
caller. Empty selections produce no requests. Parser causes remain available via
`errors.As` on `PlanningError`.
