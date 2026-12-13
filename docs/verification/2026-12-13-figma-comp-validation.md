# Offline Figma comp validation verification

- **Status:** Full local gates passed; exact-head review pending
- **Date:** 2026-12-13
- **Related:** #108

Parser and lint-rule regressions failed before implementation. Tests now cover
HTTPS design/file URLs, hyphen/colon node identity, escaped cosmetic titles,
missing/duplicate/malformed nodes, hostile hosts, ports, fragments and credential
refusal. Typed errors give a next step without echoing rejected URLs. The pure
standard-library parser and offline lint make no network request.

The rule verifies exact source locations, mixed legacy/source entries and original
sanitized parser causes. Existing exact-output, rule-count/classification and
executable documentation tests were updated for the added correctness rule;
assertions and fixture inputs remain intact. A regression for a percent-encoded
slash in a cosmetic title failed before escaped path segments were preserved.

At **5f6aae46b3dab9945d8b14f4104beaa4a11270a4**, `make ci web-test` passed, followed
by `CI=1 STARBOARD_E2E_PORT=44173 make web-e2e vscode-test site`: 43 worker / 914 app /
54 extension units, 515 browser correctness, eight performance, 45 native extension
and 90 site cases. The existing 18 correctness/six performance capability skips
are unchanged. Source stayed frozen throughout both complete runs. The parser
has 100% statement coverage under the race detector and complete lint passes.

The final documentation change places the parser README in this owning layer
and replaces stale verification history. Production Go/web/core/example inputs
are identical to the full acceptance-tested head; the full default gate runs
again at the final review head, recorded in the PR evidence table.

Not verified: hosted Figma, authentication, metadata/images, scaling, cache,
pull/check commands, Gantry fidelity or optional workflow. #108 remains open.
No dependency, lockfile, test retry, timeout or capability changes.
