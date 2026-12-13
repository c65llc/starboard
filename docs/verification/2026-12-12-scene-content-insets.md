# Scene content inset verification

- **Date:** 2026-12-12
- **Related:** #106

The geometry regression first failed to compile because layout had no insets.
Targeted renderer, scene, collapsed-preview and JSON schema tests now pass.
Vertical, horizontal and two-row grid fixtures cover neutral and themed
spacing with default, zero and explicit padding, comparing all four edges to
actual child boxes. The grid fixture uses two rows to avoid confusing minimum
height whitespace with padding. A direct renderer-consumer test covers the pure
helper. Schema tests reject negative/missing/unknown/null inset fields and accept
legacy layout objects without insets. Collapsed strips expose zero insets.

Full Go/web/build/site gates, typed worker integration, current-head Codex review
and all CI remain pending. No actual design-tool auto layout was verified here.
