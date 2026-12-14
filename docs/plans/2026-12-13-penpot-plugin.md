# Penpot plugin delivery

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #113

1. Add a workspace input library and failing public-consumer tests. Compile the
   existing JSON schema at build time, enforce resource/identity bounds and retain
   the original JSON syntax cause. Verify real CLI output and malformed inputs.
2. Translate resolved scene geometry into a pure drawing plan with flex/grid and
   absolute placement, preserving hidden/collapsed content and token provenance.
3. Implement thin Penpot 2.20.0 ports against the observed API, with component and
   persisted-token reconciliation; capability failures precede all writes.
4. Add preview/apply reconciliation and explicit removals. Test preservation of
   a designer's additional layer and invalidated in-flight results.
5. Design and implement paste/file-picker UI, bounded fixed messages, a minimal
   permission manifest and selection-to-outline export.
6. Run the real pinned Docker editor/plugin against examples, compare bounds to
   renderer scenes within 1px, persist and re-read writes, and record screenshots.
7. Each focused layer runs make ci, full web builds/tests and its required lanes,
   then receives current-head Codex review, full CI and protected merge.
