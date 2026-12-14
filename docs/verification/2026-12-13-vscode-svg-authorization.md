# VS Code SVG authorization verification

- **Status:** Local guard verified; panel/save adapters remain pending
- **Date:** 2026-12-13
- **Related:** #134

The consumer suite first failed because `svg-export-log.ts` did not exist. All
12 Vitest cases now pass, covering exact Unicode/whitespace bytes, canonical own
source paths/text, additions/removals, path/text boundary ambiguity, mutable input
isolation, bounded retention, one-use receipts/claims, invalidated in-flight renders
and claimed grants, away/back invalidation and independent panels.

Node's built-in runner also executed the same consumer cases against the actual
TypeScript module with a temporary strict-assertion adapter replacing Vitest's
`expect` calls. All 12 passed with zero skips and actual module coverage of 100%
lines, branches and functions, meeting the unchanged 95% infrastructure floor.
An earlier Vitest auto-V8 capture produced no module record and is not used as
coverage evidence. No coverage dependency or committed duplicate suite was added.

Full workspace lint/type checking passes. The exact-head full `make ci build wasm
web-test` result is recorded with its tested commit in PR evidence before
publication. Node's existing crypto API is reused; no dependencies, lockfiles,
shared shell files, generated artifacts, CI jobs or test budgets changed.

Not verified: panel protocol/save-port wiring, native VS Code dialogs, dirty-buffer
protection, exact filesystem writes, real editor acceptance or Corten. The guard
alone exposes no new VS Code command. Those adapter/runtime checks remain required;
the other five #134 command groups also remain open.
