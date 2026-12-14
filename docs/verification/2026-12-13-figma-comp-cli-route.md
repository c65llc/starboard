# Figma comp pull CLI verification

Related: #108. Builds on the separately tested pull orchestration layer.

The real command acceptance test first failed with `unknown subcommand pull`;
the command table now registers pull and retains the exact check synopsis.
The full CLI race suite passes at 97.0% package coverage; both new routing and
physical preflight functions have 100% statement coverage. All controller/report
functions remain 100% covered. Lint passes after retaining actionable errors with
standard capitalization.

Actual URL parsing, bounded HTTPS transport, provider metadata/geometry/image
responses, PNG decoding and confined on-disk writes participate in command tests.
Tests verify file-wide batching, original PNG bytes before registry versions,
shared frame/path downloads once, warm reuse without extra image requests,
invalid selected/unselected sources, physical aliases including unselected owners,
loaded-source collisions and unreadable parent causes before provider construction.
They also cover empty/legacy selection, missing token/project, safe 429 Retry-After,
intervening human source/PNG edits, malformed-cache warnings and output failure
that preserves files already committed. Exact partial writes and cache write
failures are covered by the inherited controller regressions.

The executable CLI reference verifies the real help output, every command/flag
section and a token-free empty-selection JSON example. The owning check-command
reference gap was fixed in its original layer and inherited without weakening the
reference tests.

Full gate/build results and tested SHA must be recorded before publication.
Not verified: real hosted Figma, public image-download acceptance over live network,
Gantry's end-to-end consumption, optional-token workflow, or native Corten runtime.
The trusted local fixture transport/downloader is test composition, not a public
endpoint override. Existing browser capability guards and production assertions
are unchanged.

The inherited Go synopsis regression failed for `comps pull` until the authored
website summary gained its complete command/flag row. Both check and pull rows
are now exercised by the normal Go reference gate. Full site, link, CSP, unit and
Chromium acceptance for this corrected route head must pass before publication;
record the exact commit in the PR evidence. No generated site files are committed.

Current controller inheritance preserves concurrent route history5a533c0 and
parentd91530a, including current metadata/writer/capture sources. The only
ordinary merge conflict was the authored CLI reference. Strict reference/example
tests failed when the parent text lacked the public pull section; the exact
existing pull section and example are retained, with help generated from the
combined binary. Full CLI/reference tests now pass, and the complete expected
tree is asserted. Parent acceptance, current full gates, review and CI are still
required; no hosted-provider or workflow success is claimed.

Codex finding4909657330 is reproduced through the real public command: a loaded
registry final symlink targets the selected PNG slot. Before the fix the provider
was constructed, downloaded a PNG and replaced the registry's backing bytes
before snapshot verification could refuse version recording. Plain/JSON
regressions require zero provider construction/requests and unchanged source,
backing target, link and unrelated bytes. Positive cases retain unrelated final
source/output symlinks and verify original target bytes, new PNG and versions.
No platform skip, retry or disabled assertion is added. Native symlink creation
is required; the configured Windows hosted runners provide administrator rights
([runner privileges](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#administrative-privileges)).
Local native regressions do not substitute for the current three-OS CI lane.
