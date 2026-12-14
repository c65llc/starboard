# Comp registry edit planning

Related: #108

1. Add real-source consumer regressions for mixed metadata, retained comments,
   literal dotted form factors, target binding, conflict rejection and immutable
   inputs before implementing the planner.
2. Build source-valued comp edits through core.Edit from captured sources; stage
   independent copies of PNG and registry output bytes. Run race coverage, lint
   and full local gates.
3. Keep primary writes in a separate child layer so review can assess planning
   independently of partial-write and snapshot-recheck behavior.
