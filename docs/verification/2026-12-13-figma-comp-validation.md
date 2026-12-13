# Offline Figma comp validation verification

- **Status:** In progress
- **Date:** 2026-12-13
- **Related:** #108

Frame identity tests first failed because the parser did not exist. They now
pass, including design/file URLs, hyphen/colon node identities, missing/duplicate
nodes, malformed escapes, hostile hosts, credentials, ports, fragments and query
credential refusal. Errors are typed, explain the next step and never echo the
rejected input. The pure parser uses only the standard library and no network.

The new rule's regression first failed because it was not registered. Its green
run verifies exact source locations, mixed legacy/source mappings and sanitized
original parser causes. The rule documentation supplies a broken/fixed example
for the existing executable documentation self-test. Full local gates and the
complete docs self-test remain required before publication.

References checked 2026-12-13: Figma REST file endpoints describe extracting the
file key and node-id from the node URL; plugin node-id documentation requires
converting URL hyphens to API colons.

- https://developers.figma.com/docs/rest-api/file-endpoints/
- https://developers.figma.com/docs/plugins/api/properties/nodes-id/

Not verified: authenticated metadata/image transport, pull/check commands,
cache/version behavior, fixture-PNG fidelity or the optional workflow. #108
remains open until its complete acceptance criteria pass.

The first documentation check failed because the new rule was missing from the
authoritative correctness registry and was therefore classified as quality.
Adding that classification fixes the complete rule-doc and every-ID checks.
The parser now measures 100% statement coverage; focused parser/rule tests and
the executable documentation checks pass. No network request is made by lint.

The first full gate stopped at lint: the invalid-URL fixture label triggered a
hardcoded-credential heuristic, and staticcheck requested a Boolean rewrite.
Renaming only the fixture labels and applying that equivalent predicate resolves
the complete lint check; invalid URL inputs and assertions are unchanged.

The next full gate correctly exposed the rule-table cardinality assertion: adding
one correctness rule increases the total from 39 to 40. Its exact count now
includes the new rule, with an explicit membership assertion; the other rule
classifications remain checked. Complete diagnostic/parser/lint suites pass.

The complete CLI suite next reported the new rule missing from the published
rule list and its exact-output example. Updating that documentation from the
actual CLI output fixes both existing checks. Their assertions are unchanged.

The earlier Go gate passed at eb9c0da; its browser phase was queued and was
stopped only after proving the waiter was childless and not the lease owner.
The current layer inherits accepted widget main through the updated contract.
A new regression then rejected a valid percent-encoded slash in the cosmetic
file title. Splitting escaped path segments preserves that title as one segment
while the file key still requires its canonical alphanumeric form. The regression,
complete parser/rule suites and race checks pass, with 100% parser coverage.
Fresh complete gates remain required on this integrated source.
