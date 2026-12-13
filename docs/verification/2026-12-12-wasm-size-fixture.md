# WASM size fixture verification

- **Related:** #146, #139; widget-authoring stack #96
- **Scope:** Core test entry point and unchanged artifact-size contract

The existing size check performed synchronous Brotli compression inside its generic
30-second test deadline. Full local gates timed out during compression under heavy
shared-host load (40–53 seconds); those attempts remain failed gates. No raw or
compressed size limit was shown to fail.

The size test now reads a fixture prepared before Vitest starts, enforces the same
8 MiB raw and 2,000,000-byte compressed limits, and additionally requires exact
byte equality after decompression. Its first regression failed with an actionable
message when the fixture was absent. A prepared fixture passed the focused check;
a small compressed file for different content was rejected by the actual check.

The package test entry point uses Node's existing Brotli implementation/default
quality, the installed pinned Vitest CLI and an argument array without a shell.
It forwards test filters and child failure status. Each run uses a unique temporary
directory, cleaned after completion and cancellation. Controlled checks verified
SIGTERM during preparation exits 143 without retained files, and a Vitest CLI
failure propagates nonzero status while removing the fixture. Strict lint and
TypeScript checks passed. No dependency version or lockfile changes were introduced.

Changed-source security review found no P0/P1 violations. Regex `.exec` calls in
existing test parsing are pattern matching, not command execution. Dependency age
gate: zero added/upgraded versions checked, zero failures; the manifest change only
replaces the test script. No timeout, correctness/performance assertion, retry,
capability guard or coverage floor is relaxed.

The PR evidence table records the full gate on the final published head. This
fixture preparation does not give this machine exclusive resources or solve #139's
cross-project scheduling issue. The cancellation checks were run on macOS; a real
Windows cancellation run remains unverified.

After fixture preparation passed the complete core/app/extension unit suites, a
full gate stopped because another preview occupied port 4173. #139 also tracks
preview isolation. A validated STARBOARD_E2E_PORT override now lets local runs use
an unused port while retaining strict server ownership in CI. Boundary tests
first failed without the helper, then cover the default, selected port and invalid
range/format (including shell text). No existing server is reused by CI.
