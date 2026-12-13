# Local browser resource delivery

- **Status:** Active
- **Spec:** ../specs/2026-12-12-local-browser-resources.md
- **Related:** #139

1. Prove contention, command failure and nested ownership in subprocess tests.
2. Add the dependency-free coordinator and wrap full local gates in Make and
   direct package unit/e2e/integration entry points.
3. Run coordinator regressions, full Go gate and full web gate in isolation.
4. Record limits; open a focused PR, obtain current-head Codex review and passing
   CI, then squash merge and remove the worktree.
