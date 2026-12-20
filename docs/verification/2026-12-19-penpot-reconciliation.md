# Penpot drawing reconciliation

- **Related:** #113
- **Status:** Pure redraw planner

Failing-first tests use actual exported Starboard scenes. The planner creates
area and Widgets page targets, screen/form-factor boards, widget components and
named region or instance targets in parent-first order. A stored identity and
document/kind match retain the same native ID on redraw; unsupported destructive
type or ownership changes refuse the plan.

A complete snapshot includes designer layers. The removal preview is scoped to
selected source documents and ordered child-first. A stale managed parent with
designer or unselected descendants remains with an explicit retention reason.
Moving an existing screen to a new area preserves its native board ID and its
descendants. The planner refuses duplicate native or source IDs, inconsistent
ownership, missing parents, parent cycles and oversized inventories before host
operations.

All 20 Penpot package tests pass. Authored reconciliation coverage is 100% lines
and functions, 96.81% branches; the combined authored package meets its existing
95% floors. The production package build, typecheck and scoped ESLint pass.

The actual Penpot API application port, native styles and token/component
persistence, reviewed Apply, manifest/UI and selection export, and local Docker
editor runs remain subsequent work. The focused tests perform no design writes.

## Reviewed application and component dependencies

Failing-first port tests exercise actual exported scene plans, write-free
preview, immutable review copies, explicit removal approval, current content
and inventory checks, concurrent/late preview isolation and confirmed native
operations. Designer-owned layers survive; parent IDs reach the port before
children. The tests also reproduce a widget instance appearing before its
selected component, then verify dependency-first order for arbitrary input order
and refusal of cyclic selected widget definitions. Snapshot permission failures
produce no writes; native create/remove failures retain the original cause and
confirmed operations without allowing the stale review to be reapplied.

All 28 Penpot package tests, production build, full workspace lint and typecheck
pass. Reviewed-session lines/functions are 100%, branches 97.78%; the combined
authored package is 100% lines/functions and 97.39% branches. The real Penpot
port, shape styling, manifest/UI and editor acceptance are still to be implemented.

## Native inventory boundary

The new tests first failed because the package exposed no native inventory
reader. Fake page and shape proxies now establish traversal across independent
pages, shared synthetic root IDs, nested designer layers, copied ownership
metadata, malformed ownership and repeated/cyclic native IDs. Tests also
exercise revision, unsaved geometry, live paint, layout, text, order and
ownership changes and refusal of incomplete or oversized inventories.
The focused inventory suite passes with 100% line and function coverage and
98.59% branch coverage. Full workspace lint and typecheck passed.

The proxy subset follows the recorded 2.20.0 contract and the documented
[Page](https://doc.plugins.penpot.app/interfaces/Page),
[File](https://doc.plugins.penpot.app/interfaces/File) and
[Board](https://doc.plugins.penpot.app/interfaces/Board) interfaces. A real
local editor inventory replay is pending, as are the write adapter, layout
and component fidelity, selection export, and hosted Penpot acceptance.

The local Penpot 2.20.0 native inventory probe opened one page with three
unmanaged nodes in revision 3; consecutive snapshots were identical. Review
then identified missing live child layout properties. A failing-first test
changed every field of the documented [LayoutChildProperties](https://doc.plugins.penpot.app/interfaces/LayoutChildProperties)
without changing geometry or the revision, including absolute positioning and
min/max constraints. The corrected native child inventory passes all 33 package
tests (100% lines and functions, 97.70% branches across the package).
