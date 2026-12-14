# Comp PNG provider contracts verification

- **Status:** Contracts compiled; orchestration follows in a dependent layer
- **Date:** 2026-12-13
- **Related:** #108

Provider interfaces describe pinned frame bounds, validated rendered PNG bytes
and optional verified cache reuse. Change/Result carry owned staged buffers and
retained warnings. Consumer function adapters compile against all three minimal
interfaces; existing metadata-only use-case tests remain unchanged.

The original orchestration grew beyond the focused review size when regressions
exposed shared-output cache invalidation. Its implementation, full consumer suite
and fix are retained in a dependent layer. This layer defines no Pull operation,
performs no IO and introduces no dependency, lock, generated file or CI change.
The exact-head full `make ci build wasm` result is recorded in PR evidence before
publication. No statement coverage floor or test assertion was relaxed.

Not verified by these contracts: provider behavior, PNG staging/cache orchestration,
filesystem writes, CLI, real accounts, Gantry or Corten. Those remain required
subsequent layers; #108 stays open.

## Contract layer accepted-main integration

Source `38f18b9b50ceedbe262dde609a5d2ee8805170c7` appends accepted main
`c1a95b4877e7c3d153be03b4966fe92d5374a6b8` to the reviewed contract layer.
The only manual conflict was two adjacent AGENTS.md trap rows; both existing
rows are retained. All code merged automatically. The exact source passed
`make ci build wasm`, including the complete Go race/coverage/lint, CLI/WASM,
design/example and documentation checks. No test assertion, timeout, dependency,
write grant, generated source or CI configuration changed.

PNG orchestration remains in dependent #215. Live providers, filesystem writes
and native application UI were not verified by this contract-only integration.
Fresh exact-head review and all original CI remain required before merge.

Protected queue follow-up: GitHub still reported a conflict for 6847839, but
its exact parent a1830c1 and accepted main c1a95b4 were both verified ancestors.
Merging either produced the unchanged complete tree
`d22fd409fbcafb869ae64bf304174158b9843aba`. Queue admission refused the
stack; no merge was claimed. This evidence-only continuation refreshes the
public head for another exact-head review/check cycle; it changes no product
code or test assertion.

After #200/#208/#212 actually merged, source
`1b3833edc431961a64eb180c66f8ac16ea62f2f2` appends the advanced accepted
main. The docs index and provider README retain their contract additions;
Service retains Versions and the reviewed FrameReader/ImageRenderer/ReuseChecker
ports. All other accepted code merges automatically. The exact source passed
`make ci build wasm` again. No orchestration was moved into this contract layer
and no assertion, dependency, deadline or coverage floor changed. Fresh
current-head review and all original CI remain required.
