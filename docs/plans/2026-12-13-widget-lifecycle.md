# Widget lifecycle delivery

- **Status:** Active
- **Date:** 2026-12-13
- **Related:** #197
- **Spec:** ../specs/2026-12-13-widget-lifecycle.md

1. Preserve the healthy actual-Corten reproduction and failing creation tests.
2. First layer: add the native read-only candidate-preview prerequisite. Prove
   browser/native parity, authoritative source replacement, environment propagation,
   validation, unchanged disk/buffers and refusal to write preview candidates.
   Run full gates and open a draft PR with exact-source evidence.
3. Second layer: restore the archived creation UI, connect it to that preview API,
   and prove library/dialog, preview/save/reopen, history, ownership, validation,
   preservation and failure paths. Run full gates and open the dependent draft.
4. Third layer: safe removal, tests first: reference/base refusal, native
   confirmation, no-write cancel and correct history/document restoration.
5. Dogfood the complete lifecycle on actual Corten snapshots, inspect captures,
   record shared/variant/runtime limits and run all gates. Resolve findings and
   require fresh exact-head reviews plus all CI before merging bottom-up.

The initial browser-only implementation is preserved at archival ref
refs/archive/codex/widget-creation-wip. A real native test reproduced the missing
preview call before the prerequisite was implemented. The partial full browser
run was deliberately interrupted to fix that boundary; it is not a full pass.
No existing assertions/deadlines/capability skips were relaxed.
