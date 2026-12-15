# Optional Figma comp workflow verification

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #108

The integration tests first failed before the runner and workflow wiring existed.
Real Git fixtures now prove artifact creation and scratch-index application with
literal external PNG paths, unchanged privileged working trees, binary attributes,
no-token no-op, and refusal of executable/symbolic PNGs and malformed manifests.

The actual workflow pull shell is tested with a fixture executable: no token
means zero calls, and multiple selectors reach one invocation as repeated flags.
The actual write shell is tested against local bare Git remotes: the original
head commits and dispatches CI; concurrent advances and rewinds refuse the push
and never dispatch. A tampered helper fails its pinned digest before execution.
Project pre-commit and pre-push hooks do not run. Adding a failing pre-push
fixture first reproduced a push-hook execution; disabling hooks for the push
command repairs it while preserving the advance/rewind refusal assertions. The repository credential is a fake fixture;
the follow-up GitHub dispatch is recorded by a stub rather than sent externally.

Initial write-shell runs exposed nonportable checksum/base64 options. Digest
verification now uses Node's built-in crypto and base64 whitespace removal is
portable; the unchanged push/lease assertions pass after that repair.

No live Figma credential/CDN, hosted workflow dispatch, or production screenshot
was used. These local checks do not prove account permissions or a hosted run.
The entire #108 stack and its CI/review/merge acceptance remain required.

The current complete chain passes `make ci build wasm figma-fidelity-test`,
using the trusted real Gantry v0.17.0 consumer, plus tagged Go lint. PR evidence
records each final tested source SHA. The docs index now reflects the completed
local gates; it does not claim pending cloud review/CI or merges have completed.

The Gantry evidence-guide requirement is already satisfied by its accepted
[Figma-backed comps section](https://github.com/c65llc/gantry/blob/main/docs/guides/evidence.md#figma-backed-comps),
merged in [Gantry #137](https://github.com/c65llc/gantry/pull/137) at
82eca972ec22f87381c5dedd567c08be648c462c. It explains the committed PNG path,
provider/version metadata and token-free existing fidelity behavior. No duplicate
guide section or Gantry provider path is required.

The authored helper coverage check initially failed the95% branch floor: the
workflow runner had70.59% branches despite100% lines. Five real Git boundary
cases now cover missing artifact/unknown mode, oversized capture/write manifests,
absent or malformed original revisions, preserving an existing privileged staged
edit when the scratch index is missing, and ordinary content captures without a
Figma report. Empty no-token patches also run through scratch-index validation.
All20 helper cases pass; workflow source is100% lines/branches/functions and the
pure policy is100% lines/functions with98.33% branches. Both default local and CI
gates use the same authored-source95% line/branch/function command. No production
helper or pinned-helper digest changed to obtain this coverage.


## Mixed local and Figma capture regression

The actual workflow capture shell first failed against the real CLI: ordinary
`capture --comps` refused the Figma-owned factor and stopped before the optional
pull. The corrected shell uses `capture --local-comps-only`. A cold-built actual
CLI now runs a fixed fixture screenshot command for mixed local/provider factors;
the local PNG is refreshed while provider bytes and authored source/version stay
byte-identical. The token-free path continues without a provider invocation; the
optional pull path calls once with both validated selectors. The pull remains a
recorded stub in this test; no authenticated account or real screenshot is used.

`comps-workflow-check` depends on the existing CLI build so local and CI checks
exercise this behavior from a cold checkout. All 22 real-Git/workflow cases pass.
The unchanged helper modules retain 100% lines/functions and 98.61% combined branch
coverage (policy 98.33%, runner 100%), with the same 95% floors. Token scope, pinned
helper digests, literal authorized paths, original-head lease and hook disabling
remain enforced by the existing cases. Full integration gates and fresh exact-head
review/CI remain required before publishing and merging.


## Fixed-helper module-resolution regression

Codex identified a runner symlink that retained both expected SHA-256 digests
but redirected Node to an unverified sibling policy module. The failing-first
actual write-shell fixture reproduced that module executing with the write-token
environment. Matching-byte policy and directory symlinks also reached scratch
index creation before the fix. The write shell now uses non-following metadata
to require a real scripts directory and regular helper files before hashing or
loading either module. Errors name the invalid helper and how to restore it.
The three fixtures require no imported marker, no scratch index and unchanged
HEAD, index and source. Existing write success, original-head lease, tampering
and hook refusal cases remain intact; both trusted helper digests are unchanged.
No hosted execution or authenticated workflow dispatch is claimed. Record the
final full-gate and fresh review/CI results against the published fix commit.

All three new regressions first failed against the reviewed runner; all pass
after the boundary check. The complete workflow/policy command passes all25
cases with no skips: 100% lines/functions and98.61% combined branches, retaining
the existing95% floors and unchanged pinned helper bytes.
