# Optional Figma comp workflow

- **Status:** Proposed
- **Date:** 2026-12-13
- **Related:** #108

The manual comps workflow may pull Figma comps when FIGMA_TOKEN is configured.
The token belongs only to one batched pull step; capture/build and the separate
write job must not receive it. Without the token, existing captures continue.

The pull JSON report identifies literal written paths, including PNGs outside
the content directory. Treat this artifact and patch as untrusted. Validate
canonical relative UTF-8 paths, content confinement, regular non-executable modes,
PNG signatures and binary numstat before committing. Preserve filenames with
spaces, apostrophes, brackets and Unicode through JSON and NUL-delimited Git.
Never execute project code in the write job. Validate a scratch index before
committing it; compare-and-swap the dispatched branch's original SHA so either
a concurrent advance or rewind refuses the push. The default branch never pushes.

No dependencies, live-account tests or locally rendered baseline commits.

The artifact boundary also refuses a missing artifact directory, unsupported
mode, malformed/missing original SHA, oversized manifest and missing scratch
index before changing a privileged index. Empty no-token patches and ordinary
content captures remain valid. Authored policy/runner source coverage must meet
95% lines, branches and functions through the same local/CI check.

Local capture uses `capture --local-comps-only`: existing Figma PNGs and their
source/version remain intact whether the optional token is present or absent.
A real CLI plus the actual workflow shell must verify mixed local/Figma factors
before the optional pull; a permissive capture stub is insufficient.

Before digest verification, require `scripts` to be a real directory and each
pinned helper path to be a regular file using non-following metadata. Refuse
symlinked runners, policies and helper directories before module imports or
scratch-index creation; matching hashes alone do not pin Node import resolution.
