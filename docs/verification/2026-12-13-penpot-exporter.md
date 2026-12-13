# Penpot exporter and token verification

Part of #112. An isolated pinned 2.20.0 deployment served only loopback ports.
Synthetic account credentials and master/database keys were randomly generated
and kept outside the repository. SMTP and telemetry were disabled.

Actual tests: noninteractive password login, validated board write, revision
0→1 readback, JSON/Transit file negotiation, thread/comment readback and resolved
state; native WASM export plus PNG download/signature/128×96 dimensions and visual
inspection. PAT-only `get-file` passed after enabling access tokens. PAT-only
export failed with HTTP 400 and a missing session token; ordinary JSON export
failed with HTTP 500. Those failures are limitations, not passing acceptance.

A probe initially attempted JSON decoding of an empty successful 204 response,
and token expiration initially used an invalid string. Both probe assumptions
were corrected from actual responses before capturing evidence. Neither is a
product regression or a successful test claim.

Not verified: hosted compatibility, PAT-only rendering, MCP rendering, earlier
versions, explicit activation changes/repeated token application, visual equivalence or platform pixel
baselines. Existing plugin evidence remains separately documented. No running
editor or personal browser profile was used for this follow-up. Full local gate
and fixture consistency results are recorded when completed; not yet claimed.


On 2026-12-13 the user explicitly limited Penpot testing to local Docker for now.
Hosted compatibility is therefore deferred, not a blocker for local provider
implementation. The specification retains the tested 2.20.0 local capability
boundary and the unsupported PAT-only exporter result. No hosted request or
signup was performed. The waiting full verifier was stopped before this scope
update; the corrected commit still requires the full gate.


Re-reading the already captured plugin file against pinned 2.20.0 source showed
that token activation is stored in `data.tokensStatus.activeSetIds`; it contains
the newly created set UUID. The earlier inference from empty legacy
`tokensLib.$metadata.activeSets` was incomplete. The spec now distinguishes
persisted activation from legacy export metadata without claiming that explicit
activation changes or repeated application have been tested.


## Completed local gate

Exact source `ba99b75448ec46e1015826d85eb22a9c4023006d` passed complete
`make ci build`, including formatting, SPDX, lint, WASM vet, full Go races and
coverage floors, module tidiness, examples and generated-document checks. The
credential-free five-capture consistency check passed for file/revision identity,
board geometry/type, native PNG signature/dimensions and the actual PAT export
refusal. This follow-up records verification only. Remote current-head CI and
completed clean automated review are still required before protected queue entry.

The auxiliary standards audit reported four passes, one generic test-directory
false positive (it does not recognize colocated Go `_test.go` files), and one
pre-existing unchecked-return heuristic warning. Its JSON output contained raw
control characters and was parsed without treating it as a clean audit. Actual
colocated Go tests and coverage floors passed through the complete project gate;
no application code or coverage threshold changed in this documentation work.
