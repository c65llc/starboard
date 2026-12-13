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
