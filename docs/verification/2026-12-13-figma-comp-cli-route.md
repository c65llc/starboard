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
