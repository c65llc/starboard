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
