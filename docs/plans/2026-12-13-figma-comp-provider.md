# Comp provider delivery

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #108

1. Add failing recorded-server/application tests for one file's metadata/geometry/
   images batches, actual decoded sizes, missing configuration, provider/read
   failure, malformed PNGs and safe error output.
2. Implement the thin OS-boundary adapter and trusted composition constructor,
   leaving planning, cache and writes in their existing or future layers.
3. Run race coverage, lint, architecture checks and the full gate before review.
