# Metadata check CLI verification

Related: #108, #187

The recorded-HTTPS command regressions initially failed because the private runner
and command were absent. They now pass through the real URL parser, API client,
provider and application Check use case. Two selected frames in one file perform
one metadata request despite absent PNGs and a malformed untouched cache. JSON
reports preserve target order and empty arrays and exclude URLs/credentials.

Tests cover unknown/deduplicated selectors, legacy-only/empty selection before
provider construction, invalid URL/path/dimension/config preflight, missing project
or token, unexpected arguments, current/stale/unpulled versions, 401/429 failures,
actual Retry-After wait, unchanged source/cache bytes and stdout failures. The
existing exact command-table assertions were updated for the added group rather
than removed. Private dependency composition is scoped to one invocation; there
is no global mutable HTTP factory or user endpoint override.

The complete CLI race suite passes at 96.7% package coverage; all new CLI functions
are 100% covered. The transport race suite is 100%; lint reports zero issues.
`make build wasm wasm-vet` passes the full CLI/WASM builds and platform checks.
A CLI 429 regression exposed omitted human RetryAfter duration; the owning
metadata layer was fixed failing-first and inherited while retaining operation
context, typed fields, original causes and redaction.

Not verified: live Figma access, image rendering/downloads, primary/cache writes,
pull orchestration, workflow integration or pull-to-Gantry acceptance. The upstream module repair is accepted. The full local gate passes on the
publishable source; PR evidence records its exact tested SHA and command.
Build/focused checks alone do not establish that result.

The public-command reference test now also compares every visible command's
complete synopsis with the authored website `llms.txt` source. The existing test
first failed for the new `comps check` synopsis, then passed after its source row
was added. This brings the site's command-parity check into the fast Go gate
without requiring a rendered site. Full site/link/CSP/Chromium validation remains
separate and its exact tested commit is recorded in PR evidence. No assertions,
coverage floors, CI settings or generated artifacts were relaxed.

Append-only writer integration preserves the current remote metadata-check
history and validated writer source02303cc, including its filesystem-alias
regressions. The complete natural merge tree was asserted after resolving only
the documentation index; every link from both parents remains present. Complete
CLI/reference tests pass after integration. Parent acceptance and new exact-head
full gates, automated review and CI remain required; this is not a claim that the
writer parent or the full Figma issue is merged.

The fully reviewed capture prerequisite is also inherited while its protected
queue build runs. Strict CLI synopsis, verified help and authored llms checks
first failed against the combined command table; the references now include
selective capture without dropping metadata-check or themed-export commands.
Only those three conflicted reference/test files were reconciled, and the whole
expected tree is asserted. Do not queue this CLI layer before both independent
capture and writer parents are actually accepted.
