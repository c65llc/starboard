# Portable Sketch document verification

- **Related:** #119

The initial tests failed because no portable document writer existed. The new
writer produces deterministic format-146 ZIP archives and validated page records
with stable suite UUIDv5 identity, editable rectangles and text, fixed-geometry
groups, resolved sRGB paint and region source metadata. The complete archive
passes the MIT-licensed, pinned 6.5.0 JSON schemas with no network request.
Tests verify byte stability, identity reuse across mode and geometry changes,
UTF-16 text ranges, and invalid or oversized input refusal. The new package
passes race tests at 96% statement coverage, vet and configured lint.

The free official Sketch CLI 2026.4.2 (238559) exported the original test
fixture at exactly 320×240, but its native format migration left the artboard
background transparent. A failing regression led to a locked, explicit backing
layer for opaque or translucent surfaces. Re-exporting the corrected document
produced a fully opaque 320×240 RGB PNG with a white corner and visible text,
solid fill and dashed border. The current CLI found no duplicates in its eight
identity pools, migrated the archive to version 197 and retained the frame,
region and text identities, authored region metadata and text.

The actual exported PNG SHA-256 is
`04d976437bbf316d3ff503915900c9e566c42a1b2e151c0f567674717f2f6a78`.
Reproduce the native proof with the official free CLI on a Mac:

```sh
STARBOARD_SKETCHTOOL_PATH=/path/to/Sketch.app/Contents/MacOS/sketchtool \
  go test -tags sketchtool ./internal/sketch -run TestPortableArchiveNativeSketchCLI -v
```

The scene projection, symbols, linked library colors and CLI/MCP export remain
subsequent layers. Interactive Sketch opening, current native Stack geometry,
save/reopen screenshots and library switching remain editor-dependent.
