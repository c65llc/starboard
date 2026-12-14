# Themed scene export delivery

- **Status:** Live
- **Date:** 2026-12-14
- **Related:** #107, #113
- **Spec:** [Contract](../specs/2026-12-14-scene-theme-export.md)

1. Add failing consumer tests for screen/widget parity with core scenes, default
   neutrality, mode defaults/order and themed stdout/file equivalence.
2. Add failing refusal tests for unknown/malformed modes, missing/unusable design
   contracts and unchanged destination contents on every invalid request.
3. Register the flags, reuse strict renderer validation with command-correct
   diagnostics and pass the requested theme to both core scene entry points.
4. Document the public flags and limits; run the focused consumer tests, full
   make ci and build/wasm, plus command-documentation checks. Record exact evidence
   before requesting current-head Codex review, all CI and protected merging.
