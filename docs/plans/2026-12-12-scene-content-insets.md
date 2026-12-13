# Scene content inset delivery

- **Status:** Active
- **Date:** 2026-12-12
- **Related:** #106
- **Spec:** ../specs/2026-12-12-scene-content-insets.md

1. Add failing consumer tests comparing vertical, horizontal and grid child
   offsets against actual neutral/themed renderer geometry, with default, zero
   and explicit padding. Add collapsed and schema compatibility regressions.
2. Expose the renderer spacing calculation through a small pure helper and
   attach it to layout intent. Keep collapsed output and schema precise.
3. Run targeted tests, full Go/web/build/site gates, then current-head Codex
   review and all CI. Integrate into the typed worker layer before publishing it.
