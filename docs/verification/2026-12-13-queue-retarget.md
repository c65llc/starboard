# Native queue retarget recovery

- **Status:** Observed and documented; documentation review pending
- **Date:** 2026-12-13
- **Related:** #192, #178

Native stack admission reported #180 and #174 added before #180 completed.
After #180 merged at 1183644c09fb55537a5faf0eb44b3dbed852fa41, #174 retargeted to
main and its GraphQL mergeQueueEntry was null. Its unchanged 6013774 head retained
a clean Codex receipt and every latest original check passed. Re-admission yielded
an AWAITING_CHECKS entry; merge-group run 49127829766 passed every job (the intended
bundle skip remained), and #174 merged at f2673b8b6777eafebbcab26c0fc2a66d51fe8cfb.

The subsequent #175/#190 batch request was rejected for merge conflicts; neither
PR had a queue entry afterward. Integrating accepted f2673b8 into #175 exposed
only docs/README.md and docs/reference/screens-yaml.md conflicts. Keeping the
validated additions produced ea1247f with a tree identical to dd97ab7, verified
with an unrestricted git diff. The full local gate passed again. The dependent
metadata repair likewise retained its complete reviewed tree and passed its gate;
new exact-head reviews and CI were requested before any further admission.

No branch protection, capability guard, timeout or test assertion changed. These
observations establish a recovery procedure, not a fix to GitHub's service or a
promise that every stack behaves this way. A missing entry on a merged PR is
normal; an unknown/transient observation alone is insufficient to restart work.
