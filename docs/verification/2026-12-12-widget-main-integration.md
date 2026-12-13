# Widget foundation and project-command integration

- **Date:** 2026-12-12
- **Related:** #96, #139, #153, #154

The foundation now includes main's shared project-menu/undo behavior. Combined
behavior requires full build/unit, browser/performance and native verification
before publishing. The shared picker focus handoff and short native profile
repairs are applied in this lowest owning layer so dependents inherit them.
Their prior failing-first and passing evidence remains in the validation layer;
this layer must verify the repairs against its own combined source.

No product guard, assertion, deadline, retry, skip, dependency or baseline changes
for these driver repairs. Corten native runtime propagation and later definition
forms remain unverified by this foundation. Current-head Codex review and all
cloud checks are mandatory before merge.
