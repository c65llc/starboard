# Starboard Penpot plugin

This workspace package validates version 1 design scenes and produces pure
drawing plans for the #113 plugin stack. It exposes no Penpot draw command yet.
Host adapters, reconciliation, UI and actual local Docker acceptance follow as
focused layers.

## Development

Use Node 24 and the root web workspace's pinned pnpm 12. From the repository root,
run `make build wasm`, then `cd web && pnpm install --frozen-lockfile && pnpm lint
&& pnpm build && CI=1 pnpm test`. The normal recursive build/test includes this
package. Its tests use actual `starboard export scene` output from every example.
Run the full local `make ci` before publication.
For a focused build from a fresh checkout, run `pnpm --filter
"@c65llc/starboard-penpot-plugin..." build` from `web/`; the trailing ellipsis
builds core declarations before the plugin.

## Input API

`parseSceneInput(text)` returns newly owned SceneDocument objects in input order,
accepting one document or the CLI array. It refuses unknown members/versions,
invalid layout/paint/token data and duplicate screen/form-factor or widget IDs.
Limits are 4 MiB UTF-8, 512 scenes, 64 nesting levels and 100000 JSON objects.
SceneInputError describes recovery; invalid JSON retains its original syntax
cause without echoing source text in the public message.

The authoritative scene schema is compiled during the build into static code.
AJV is build-only; there is no runtime compiler or remote schema request. Generated
files stay in ignored `dist/`. Coverage targets authored input logic
separately from generated schema code; tests exercise both through the built API.
No configuration, account or credential is needed for this input layer.

## Drawing-plan API

`planSceneInput(text)` validates the complete batch and returns ordered
`PenpotDocumentPlan` objects without host operations. Each plan retains document
metadata, root geometry, paint, modes and token provenance. Regions retain all
original renderer bounds and parent-relative coordinates without rounding. Named
ancestry supplies stable identities when siblings are inserted or reordered;
ambiguous identities or overflowing relative coordinates fail with
`ScenePlanError` and a recovery step.

Flex direction, wrapping, clipping, grid columns, widths and resolved caption
insets remain explicit. An unset grid column count uses the renderer's default
of two. Regions with explicit positions and children of non-layout containers use
absolute placement. Hidden/collapsed descendants and template items remain in the
plan; widget references and authored overrides remain metadata for the host.

Legacy scenes without container insets remain valid input, but cannot produce an
accurate layout plan: re-export with the current CLI when `ScenePlanError` names
missing insets. Input failures remain `SceneInputError`, preserving syntax causes.
No credential, account, network request or SDK dependency is needed. The planner
has no write capability; actual editor fidelity is verified by the later adapter.

## Redraw reconciliation

`planReconciliation(plans, observed)` consumes validated drawing plans and a
complete native inventory, including designer-owned descendants. It uses stored
plugin identities and document ownership to reuse native IDs. Page and region
names, parent relationships and geometry targets are ordered parent-first.
Widget references target component instances on screen boards; widget definitions
have their own Widgets page.

Only obsolete layers belonging to a selected source document are candidates for
removal. The returned removal list is ordered child-first and must be reviewed
before the host applies it. A stale parent containing a designer or unselected
layer is listed as retained. Changing a matched board into a different native
kind, ambiguous IDs, missing owner or parents, and cyclic inventories refuse
the entire plan. The actual host inventory adapter, reviewed Apply and persisted
editor verification are separate layers.

## Reviewed application session

`new RedrawSession(port)` owns the current preview. `preview(sceneJSON)` reads a
complete native inventory and content stamp, plans the redraw and returns a
copy for display. `apply(reviewId, approveRemovals)` re-reads the file before
any mutation; it rejects stale inventories or content, old review IDs and
unapproved removals. `discard()` invalidates a review when the source changes.
The session serializes native writes and resolves parent IDs from confirmed
operations; selected widget definitions precede dependent instances. The native
adapter must supply a content stamp that changes for affected geometry/styles.
An interrupted application returns `RedrawApplyError` with confirmed operations
and the original cause, so the UI can guide a fresh preview or undo without
claiming that Penpot provides an atomic transaction.

## Native inventory

`readPenpotSnapshot(file)` reads all native pages and their shape trees. Page
roots are local to each page and are represented by the owning page ID. The
snapshot keeps designer-owned shapes and their parents, and combines the file
revision with live geometry, styling, layout, text, order and ownership data
so a pending redraw can detect unsaved changes. Incomplete inventories,
invalid metadata and repeated native IDs fail before any write.

`encodePenpotOwnership(id, target)` stores versioned identity and document
ownership under `STARBOARD_OWNERSHIP_KEY`. The stored native ID must match the
shape being read. A designer's copied layer therefore remains unowned even
when Penpot copies the original layer's plugin metadata.
