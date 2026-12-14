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
