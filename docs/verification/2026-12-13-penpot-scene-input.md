# Penpot scene input verification

- **Status:** Consumer checks verified; full exact-head gate before publication
- **Date:** 2026-12-13
- **Related:** #113

The public-consumer suite first failed because the input module did not exist.
Eight consumers now pass through the built package API: every examples/ project's
actual CLI export; JSON syntax/original cause; UTF-8, nesting, object and collection
limits; unknown fields/versions, invalid nested layout/bindings and nonfinite
numbers; unique drawing identities; exact size/count boundaries and owned results;
execution with dynamic string code generation disabled; and optional legacy
insets retained without invented geometry. Authored input logic has 100% lines,
branches and functions. Generated schema code is exercised but that percentage
does not describe its internal branches or the whole project.

Full workspace lint/types and the package production build pass. The exact-head
full local gate/build/web results are recorded in PR evidence before publication.
Age gate: three direct build-tool versions checked, three passed, zero failed;
pnpm's unchanged 72-hour policy also verified all 843 resolved lockfile entries.
Only the required new workspace importer and registry deprecation metadata changed
in the lockfile; no existing package version changed.

Not verified: Penpot SDK calls, drawings/layout fidelity, library components,
persisted token bindings, redraw/removal safety, UI/permissions, selection export,
local Docker acceptance or hosted compatibility. These remain the rest of #113;
this input layer cannot write a design file.
