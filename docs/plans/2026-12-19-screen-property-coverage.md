# Complete the screen and widget property editor

- **Related:** #81, #96
- **Spec:** [Screen and widget property coverage](../specs/2026-12-19-screen-property-coverage.md)

1. Add failing core regressions for explicitly selected form factors and separate
   authored instance properties. Preserve the expanded model for drawing and
   expose the authored fields to the web core type.
2. Add failing layout copy and inspector tests for state, interaction and transition
   retention, instance inheritance, form-factor selection and structured editing.
   Add controls using the existing form and validation transaction. Check browsing,
   saved source, reset and reopening with desktop, phone and tablet variants.
3. Run complete routed gates and record actual Corten-source and browser evidence.
   Keep Corten native/runtime propagation qualified by its own available evidence.
