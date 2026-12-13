# Comp resolution verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #108

A valid 2x3 PNG was first accepted and staged for two 200x100 targets; the
consumer regression failed before actual dimensions crossed the rendering
boundary. RenderedPNG now carries decoded width/height, and Pull rejects any
undersized target before returning staged changes. Tests cover independent width
and height failures, a larger target sharing a frame, unchanged sufficient PNGs,
owned byte buffers and all earlier cache/provider failures. Test renderers now use
real encoded PNG fixtures. Race tests pass at 100% package coverage; complete lint
passes. The fixture-helper rename changes no behavior or assertion.

The exact-head `make ci build wasm` result is recorded with the tested commit
in PR evidence before publication. The real provider adapter remains a later
layer. No live Figma,
filesystem cache/application or CLI integration is claimed. No dependency, lockfile,
generated file, CI configuration, timeout, retry or capability guard changed.
