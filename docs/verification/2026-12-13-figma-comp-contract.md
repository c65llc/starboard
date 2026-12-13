# Figma comp contract verification

- **Status:** Local contract gates passed; parent integration/review pending
- **Date:** 2026-12-13
- **Related:** #108

Registry, schema, public model/edit/reopen and capture regressions failed before
source objects were supported. The contract preserves frame URL, committed PNG
and opaque version through parse, format and model/edit round trips. Offline
consumers retain normalized local paths; source fields and portable PNG paths
are validated at registry/property/schema boundaries.

Failing-first capture regressions exposed literal aliases, planned screenshot
cleanup before protection, directory aliases and existing Unicode-normalized
filename aliases. Protection checks every managed destination before a plan,
cleanup, Gantry call or capture command. The confined filesystem compares parent
identities/suffixes and existing Lstat identities, preserving original metadata
errors and leaving final symlink contents unfollowed. Four capture modes refuse
conflicts without touching managed bytes or declarations. Windows fixtures use
native junctions and require Go Root's refusal of absolute junctions; Unix fixtures
exercise relative aliases. Every filesystem checks managed-image preservation;
distinct Unicode filenames may capture only without modifying the managed PNG.
No test skips, retries or assertion relaxation were introduced.

At **0a54641b0ea0d7023b460540a13841deab5b2d6c**, the complete default Go/design/examples
gate and web units passed after #187's source-archive release fix. The E2E attempt
initially omitted the reserved alternate port and stopped before tests because
4173 was occupied. With CI=1 and STARBOARD_E2E_PORT=44173, the remaining lanes
passed: 515 correctness cases, eight performance cases, 45 native extension cases
and 90 site cases. The existing 18 correctness/six performance capability skips
are unchanged. Units passed 43 worker / 914 app / 54 extension. Both complete
logs identify the same source head; no other process was stopped.

CLI/filesystem race coverage is 96.5% / 98.2%; all new destination comparison
helpers are 100%, and lint passes. Integrating reviewed controls parent 853fca8
adds only accepted queue configuration/checks, Go script-coverage preparation and
documentation. Production web/core/internal/example/design inputs are unchanged;
the complete Go gate must pass again at the integrated head before publication.
Its SHA/result and exact-head review belong in the PR evidence table.

Not verified: Windows junction execution (cloud CI pending), Figma identity/HTTP,
remote versions, scaling, cache, pull/check commands, Gantry PNG fidelity chain,
optional authenticated workflow, or native Corten runtime. No OS locking or
arbitrary capture-command confinement is claimed. #108 remains open.
