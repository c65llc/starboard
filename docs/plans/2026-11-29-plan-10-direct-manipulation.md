# Plan 10: Direct Manipulation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the screen view, the wireframe becomes a canvas you edit by hand: click a region to select it, edit its label in place, drag it somewhere else, drop new regions from a palette, and undo or redo any of it. Every gesture has a keyboard path.

**Architecture:**
- Core gains `renderLayout`: the same SVG as `render`, plus each region's path and bounds and the layout root's bounds. It also gains a `moveRegionTo` edit op, which moves a region into another list.
- The web app gets a `Canvas` component. It shows the SVG as an `<img>`, as today, and lays a hit layer of focusable HTML elements over it, positioned from the bounds.
  - Selection is by path and is the app's selection, so the canvas, the region tree and the inspector stay in sync.
  - Drop targets ("slots") come from pure functions in `screens/canvas.ts`. Whether core would accept a drop is checked with a dry-run `core.edit` before the drop.
- Undo and redo live in `screens/history.ts`. Each step keeps the text of the files an edit changed, before and after. Undo writes the "before" texts back through `app.applyChanges`.

**Tech Stack:** Go (core, renderer, wasm bridge), TypeScript, Preact and `@preact/signals`, Vitest, Playwright with axe.

**Spec:** [`docs/specs/2026-11-29-visual-editing-design.md`](../specs/2026-11-29-visual-editing-design.md): Project 2, and *Rulings from the builder check* 8.

## Global Constraints

- Every new `.go`, `.ts`, `.tsx` and `.css` file has the AGPL SPDX header and `Copyright 2026 C65 LLC`.
- The repo is public: no local paths or usernames in committed files.
- **The wireframe stays an `<img>`** of core's SVG (ruling 8). The hit layer is HTML over it. The app never draws or inlines the SVG.
- **Selection is by path, never by name**, because region names can repeat (ruling 8). The canvas draws the selection itself, in HTML, so a selection change does not re-render.
- **`render`, `renderMany` and `moveRegion` are unchanged.** `renderLayout` and `moveRegionTo` are additive.
- **The region tree and the inspector stay as they are**, apart from their edits now going through history.
- **Every edit goes through core** (`app.applyEdit`). The app never writes YAML itself; undo writes back texts core produced.
- **Long tasks:** no main-thread task of 100 ms or more at the CI runner's speed (`e2e/cpu.ts`, `runAtRunnerSpeed`).
- **Accessibility:** axe finds nothing in light or dark, in each canvas state (selected, label editing, move mode). Every hit element has an accessible name, and every mode change is announced in a live region.
- **Flakes:** a flaky test is made deterministic, never retried.
- **Toolchain:**
  - Node 24 via fnm (`fnm use 24.22.3`);
  - pnpm only as `corepack pnpm` from `web/`;
  - Playwright always with `CI=1`.
- **Gate:** `make ci web-test` and the web app's Playwright suite in all three browsers. Run `make vscode-test` when `vscode-messages.ts` changes.
- **Commits:** author `Don Albrecht <107735+dalbrecht@users.noreply.github.com>`, each ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Stage by name. Never force-push.

## Review Focus

1. **Two regions with the same name.** Selecting one on the canvas selects, outlines and edits only that one. Owner: Task 4, `canvas.spec.ts` "duplicate names".
2. **A region clipped out of the body** (the layout overflows). It has no hit element, nothing throws, and the region tree still reaches it. Owner: Task 1 (`shown: false`) and Task 4.
3. **An impossible drop:** into the region's own child, into a kind that holds no children, or from the default layout into an override. Core refuses it, and the canvas shows that before the drop and changes nothing. Owner: Task 2 (refusals) and Task 5 (shown before the drop).
4. **A file changed on disk between an edit and its undo.** Undo refuses with a message, and never overwrites the newer text. Owner: Task 3, `history.test.ts` "stale".
5. **A form factor with a layout override.** The canvas edits `layouts.<formFactor>`, and paths, slots and the path after a move all use that root. Owner: Task 2 and Task 5, `canvas.test.ts` "override".

---

### Task 1: Core `renderLayout`

**Files:**
- Modify:
  - `internal/render/render.go`, adding `Box` and `WireframeBoxes`;
  - `core/core.go`, adding `Layout` and `RenderLayout`;
  - `internal/wasmbridge/bridge.go`, adding `"renderLayout"` and appending it to `Names`;
  - `internal/wasmbridge/bridge_test.go`, updating `TestNamesAreTheBridge`;
  - `web/core/src/{protocol,client,types}.ts`;
  - `web/app/src/host/vscode-messages.ts`, adding `"renderLayout"` to `CORE_FNS` and to the proxy's switch;
  - `docs/reference/core.md`.
- Test: `internal/render/render_test.go`, `core/core_test.go`, `web/core/test/core.test.ts`, and the VS Code proxy's existing test of `CORE_FNS`.

**Interfaces:**
- Go, package `render`:
  - `type Box struct { Path string; X, Y, W, H float64; Axis string; Shown bool }` with JSON tags `path x y w h axis shown`.
  - `Axis` is `"column"` for `column` and `section`, `"row"` for `row` and `bar` (the kinds in `registry.Containers`), and `""` for every other kind.
  - `func WireframeBoxes(s *registry.Screen, ffName string, ff config.FormFactor) (svg []byte, root Box, regions []Box)`.
  - The SVG is byte-identical to `Wireframe`'s.
  - `root` is the area `top` lays the layout out in. Its `Path` is `s.LayoutPath(ffName)`, its `Axis` is `"column"` and `Shown` is true.
  - `regions` has one `Box` per region, in `registry.WalkFrom(layout, s.LayoutPath(ffName), …)` order.
- Go, package `core`:
  - `type Layout struct { SVG string; Width, Height float64; Root render.Box; Regions []render.Box }` with JSON tags `svg width height root regions`.
  - `func RenderLayout(f Files, screenID, formFactor string) (Layout, error)`. It has the same errors and the same `""` form factor default as `Render`.
- TS:
  - `RegionBox { path: string; x: number; y: number; w: number; h: number; axis: "column" | "row" | ""; shown: boolean }`;
  - `RenderLayout { svg: string; width: number; height: number; root: RegionBox; regions: RegionBox[] }`;
  - `StarboardCore.renderLayout(files, screen, formFactor): Promise<RenderLayout>`.

- [ ] **Step 1: Write the failing tests** in `render_test.go`.
  - `TestWireframeBoxesSVGUnchanged`: for every screen and form factor of the example project, the SVG equals `Wireframe`'s.
  - `TestWireframeBoxesPaths`: the paths equal `registry.WalkFrom`'s, in order. A nested child's box lies inside its parent's box.
  - `TestWireframeBoxesListItem`: the `…item` box is the first drawn copy (the one with its name).
  - `TestWireframeBoxesClipped`: a layout that overflows gives the clipped regions `Shown: false` and a zero rect, and a region drawn partly past the clip has its box cut to the clip.
  - `TestWireframeBoxesOverride`: an override's paths start `layouts.<ff>[`.
  - `TestWireframeBoxesAxis`: `bar` gives `"row"`, `section` gives `"column"`, `text` gives `""`.
- [ ] **Step 2: Run** `go test ./internal/render/`. Expected: FAIL, `WireframeBoxes` undefined.
- [ ] **Step 3: Implement.**
  - Thread each region's path through `top`, `stack`, `across`, `region` and `regionIn`, and record the drawn `rect` in a `map[string]rect` on the renderer when `visible` passes. Only the `i == 0` copy of a list item records.
  - Then walk the layout with `registry.WalkFrom` to build `regions` in tree order. A path with no recorded rect gets `Shown: false`.
  - `Wireframe` and `WireframeHighlighted` keep their signatures and output.
- [ ] **Step 4: Run** `go test ./internal/render/`. Expected: PASS.
- [ ] **Step 5: Add `RenderLayout`, the bridge entry and the TS client,** with tests mirroring `Render`'s and `TestNamesAreTheBridge`.
  - `core.test.ts` checks one region's path and that `svg` starts `<svg`.
  - Rebuild the wasm as the Makefile's `wasm` target does.
- [ ] **Step 6: Add `renderLayout` to the VS Code proxy** (`CORE_FNS` and the switch, the same shape as `render`), and document `renderLayout` in `docs/reference/core.md` next to `render`.
- [ ] **Step 7: Run** `make ci web-test` and `make vscode-test`. Expected: PASS.
- [ ] **Step 8: Commit** `feat(core): renderLayout returns each region's path and bounds`.

### Task 2: Core `moveRegionTo`

**Files:**
- Modify:
  - `core/edit.go`: `EditOp` gains `To string \`json:"to"\``, the op list doc gains `moveRegionTo`, and `regionOp` gets a branch for it;
  - `web/core/src/types.ts`: `EditOp` gains `to?: string`;
  - `docs/reference/core.md`.
- Test: `core/edit_test.go`, plus new golden files in `core/testdata/edit/`: `move-to-container.yaml`, `move-to-top.yaml`, `move-to-override.yaml` and `move-to-new-children.yaml`.

**Interfaces:**
- `moveRegionTo` moves the region at `Path` into the list `To` names, at `Index`.
  - `To` follows `insertRegion`'s `Path` convention: `""` is the top-level layout, `layouts.<formFactor>` is an override's top level, and anything else is the `children` of the region at `To`. A missing `children` is created.
  - `Index` counts in the destination list with the moved region already taken out, so `0..len`.
  - The node moves as it is, comments included.
- It is refused, with no change, when:
  - `Path` names a list's item or a nav item (`ErrBadPath`);
  - `To` is a region whose kind is not in `registry.Containers` (`ErrBadEdit`);
  - `To` is `Path` itself or lies inside it (`ErrBadEdit`, "a region cannot move into itself");
  - `To` and `Path` are in different layout trees, the default layout and an override, or two overrides (`ErrBadEdit`, "a region moves within one layout");
  - `Index` is out of range (`ErrBadEdit`).

- [ ] **Step 1: Write the failing tests.**
  - Golden tests for the four files above, in the style of `move-region.yaml`. A comment on the moved region travels with it.
  - `TestMoveRegionToRefuses`, a table over the five refusals. Each checks `errors.Is` and that `EditResult` is empty.
  - `TestMoveRegionToSameList` checks that moving within one list with `To` equal to the region's own parent matches `moveRegion`'s output for the same index.
- [ ] **Step 2: Run** `go test ./core/ -run 'MoveRegionTo|Golden'`. Expected: FAIL, unknown op.
- [ ] **Step 3: Implement** using the existing `resolve`. Resolve the destination list *before* deleting the source (deleting can shift an index in `To`'s own path), then delete, then insert at `Index` as given. `Index` already counts with the source removed, so there is no adjustment, even within one list: moving A in `[A, B, C]` to 2 gives `[B, C, A]`.
- [ ] **Step 4: Run** `go test ./core/`. Expected: PASS.
- [ ] **Step 5: Add `to?` to the TS `EditOp`, document the op** in `docs/reference/core.md`, rebuild the wasm and run `make ci web-test`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(core): moveRegionTo moves a region into another list`.

### Task 3: Undo and redo

**Files:**
- Modify:
  - `web/app/src/state.ts`: `change`, `applyEdit` and `applyChanges` take an optional `onChange`;
  - `web/app/src/screens/editor.ts`: its `edit` goes through history;
  - `web/app/src/views/Screens.tsx`: Undo and Redo buttons in the screen view's toolbar, and the key handler on the view's root.
- Create: `web/app/src/screens/history.ts`.
- Test: `web/app/test/unit/history.test.ts` and `web/app/test/unit/state.test.ts` (the `onChange` cases).

**Interfaces:**
- `state.ts`:
  - `type FileChange = { before: Record<string, string | null>; after: Record<string, string | null> }`.
  - `applyEdit(ops: EditOp[], onChange?: (c: FileChange) => void)` and `applyChanges(changes, onChange?)`.
  - `before` is each changed path's text in `files.value` at the moment `make` ran, or `null` when absent. `after` is the changes.
  - `onChange` is called only when the outcome is `"saved"` or `"pending"`.
- `history.ts`:
  - `edit(ops: EditOp[], sel?: { before?: Selection; after?: Selection }): Promise<EditOutcome>` runs `ops` through `app.applyEdit` (under `editor.ts`'s `run`, so the status line works as today) and records a step: `{ change: FileChange; selectBefore: Selection; selectAfter: Selection }`.
  - `selectBefore` is `sel.before ?? app.selection.value` at the call. `selectAfter` is `sel.after ?? app.selection.value` after the edit. Recording a step clears the redo stack.
  - A caller that changes the selection *before* calling `edit` must pass the selection it started from as `sel.before`, or undo restores the wrong one.
  - `undo(): Promise<EditOutcome | null>` and `redo(): Promise<EditOutcome | null>`.
    - Each applies the step's `before` (or `after`) with `app.applyChanges` and restores its selection.
    - It returns `null` when there is nothing to undo or redo.
    - The status line says `Undone` or `Redone`.
  - `canUndo` and `canRedo` are `computed` signals.
  - At most 100 steps are kept; the oldest is dropped.
  - **Stale:** before undo, every path in the step's `after` must equal the current text (`null` meaning absent), and before redo the same holds for `before`. If not, both stacks clear and the status line says `Can't undo: the files changed since that edit.` (or `Can't redo: …`). Nothing is written.
  - Both stacks clear when `app.reads` moves (an open or a reload).
  - `undoKey(e: KeyboardEvent): "undo" | "redo" | null`:
    - Mod+Z gives `"undo"`;
    - Mod+Shift+Z and Ctrl+Y give `"redo"`;
    - Mod is `metaKey` or `ctrlKey`;
    - it gives `null` when the target is an `input`, a `textarea`, a `select` or inside `[contenteditable]`, so text fields and the Source tab keep their own undo.
- `editor.ts`'s exported `edit(ops)` becomes history's `edit`, so the tree, the inspector, "+ Region", "Remove" and "Make a layout override" all record steps.
- Two existing callers in `Screens.tsx` change the selection before they edit, and must pass what it was:
  - `keepSelectionUnlessSaved` selects the destination first, so it passes the `before` it already captures as `sel.before`, and the destination as `sel.after`;
  - `remove` clears the region selection first, so it captures the selection beforehand and passes it as `sel.before`.

- [ ] **Step 1: Write the failing tests.**
  - `state.test.ts`: `onChange` gets the right `before` and `after` for a saved edit, and is not called for `"failed"` or `"discarded"`.
  - `history.test.ts`, with a fake `app` as the existing state tests build one:
    - edit, undo, redo round-trips the file text and the selection;
    - `sel.before` wins over the selection at the call: undo restores it, not the selection the caller had already moved to;
    - a new edit after an undo clears redo;
    - **stale**: a file changed between the edit and the undo means undo writes nothing and clears both stacks;
    - the 101st step drops the first;
    - a move of `app.reads` clears both stacks;
    - `undoKey` table: Meta+Z, Ctrl+Z, Meta+Shift+Z, Ctrl+Y, plain Z, and Meta+Z in an `input`.
- [ ] **Step 2: Run** `corepack pnpm -F app test -- history state`. Expected: FAIL.
- [ ] **Step 3: Implement** `onChange` in `state.ts`, then `history.ts`.
- [ ] **Step 4: Wire it into the screen view.**
  - Undo and Redo buttons go beside the form factor controls, labelled "Undo" and "Redo" and disabled by `canUndo` and `canRedo`.
  - A `keydown` handler on the Screens view root calls `undoKey`, then `preventDefault` and `undo()`/`redo()`.
- [ ] **Step 5: Run** the unit tests, then `make ci web-test`. Expected: PASS.
- [ ] **Step 6: E2E.** In `screens.spec.ts`:
  - rename a region in the inspector, press Mod+Z, and see the old label in the tree. Press Mod+Shift+Z and see the new one. Do the same with the buttons;
  - Alt+Down moves a region in the tree; Mod+Z puts it back, and the moved region (not whatever now sits at its destination) is selected again;
  - "Remove" a region; Mod+Z restores it, and it is selected again.
  - Run `CI=1 corepack pnpm -F app exec playwright test e2e/screens.spec.ts`. Expected: PASS.
- [ ] **Step 7: Commit** `feat(app): undo and redo for screen edits`.

### Task 4: The canvas: hit layer, selection and label editing

**Files:**
- Create:
  - `web/app/src/components/Canvas.tsx`;
  - `web/app/src/views/canvas.css`, imported where `screens.css` is;
  - `web/app/e2e/canvas.spec.ts`.
- Modify:
  - `web/app/src/views/Screens.tsx`: `<Canvas>` replaces `<Wireframe>` in the Layout tab, and `selectedName` goes;
  - `web/app/e2e/wireframe-selection.spec.ts`, which asserts the name highlight: move what still applies into `canvas.spec.ts` and delete the rest.
- Keep: `components/Wireframe.tsx`, still used by `Storyboard`, `RefChip` and `WalkCurrent`.

**Interfaces:**
- `Canvas` takes these props:
  - `files: Files`, `screen: Screen`, `formFactor: string`;
  - `root: string` (`""` or `layouts.<formFactor>`, as `Aside` computes it);
  - `layout: Region[]` (the shown layout);
  - `selected?: string` (a region path);
  - `onSelect(path?: string)`;
  - `children?` for the palette (Task 6).
- It calls `getCore().renderLayout` when `files`, `screen.id` or `formFactor` change, and keeps the last drawing while the next one renders, as `Wireframe` does. Its error and busy states read as `Wireframe`'s.
- **Markup:**
  - A `position: relative` wrapper holds the `<img>` (width 100%), with an overlay `div` at `inset: 0`.
  - The overlay is `role="listbox"`, `aria-label="Regions of <screen title or id> on <formFactor>"`.
  - Each region with `shown: true` gets a `div role="option"`, positioned in percent of `width`/`height` (left `x/width`, and so on). In tree order, so a child sits above its parent.
  - Each option's accessible name is `regionName(region)`, then the kind (`"search · text"`), found with `findRegion(layout, path)`.
  - It has `aria-selected` when its path is `selected`.
- **Selection:**
  - A click selects that option's path; a click on the overlay's empty area clears it.
  - The selected option draws a 2 px outline in the accent token. The SVG is not re-rendered.
- **Keyboard:**
  - The listbox is one Tab stop (roving `tabindex`), focusing the selected option or else the first.
  - Up/Left and Down/Right go to the previous and next option in tree order, and select it. Home and End go to the first and last.
  - Escape clears the selection.
- **Label editing:**
  - Double-click, or Enter on the focused option, puts an `<input aria-label="Label of <name>">` over the option's box, holding `region.label || ""`.
  - Enter or blur commits through history's `edit` with `[{ op: "set", screen, path, key: "label", value: trimmed || null }]`. Escape cancels.
  - Focus returns to the option either way. No change means no edit.
- A live region (`role="status"`) under the canvas says `Selected <name>` and `Editing the label of <name>`.

- [ ] **Step 1: Write the failing e2e** `canvas.spec.ts`, on the example project.
  - Clicking a region on the canvas selects the same row in the region tree, and the inspector shows it. The reverse works too.
  - "duplicate names": in a layout where two regions share a name, clicking the second gives only it `aria-selected`, and the tree selects its path.
  - Keyboard: Tab into the canvas; Down moves the selection, and the tree follows; Enter opens the label input; type, Enter; the tree and the Source tab show the new label; Mod+Z restores it.
  - "clipped": a screen whose layout overflows has no option for the clipped region, and no console error.
  - axe finds nothing in light and dark, with a region selected and with the label input open.
- [ ] **Step 2: Run** `CI=1 corepack pnpm -F app exec playwright test e2e/canvas.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `Canvas.tsx` and `canvas.css`, and wire them into `Screens.tsx`.
- [ ] **Step 4: Run** `canvas.spec.ts`, then the whole Playwright suite in all three browsers. Expected: PASS.
- [ ] **Step 5: Commit** `feat(app): the screen's wireframe is a canvas you select and edit on`.

### Task 5: Moving regions: drag and keyboard move mode

**Files:**
- Create:
  - `web/app/src/screens/canvas.ts`;
  - `web/app/test/unit/canvas.test.ts`.
- Modify: `Canvas.tsx`, `canvas.css` and `canvas.spec.ts`.

**Interfaces** (all in `screens/canvas.ts`, pure):
- `Slot { into: string; index: number; path: string; line: { x1: number; y1: number; x2: number; y2: number }; label: string; inside: boolean }`.
  - `into` follows `moveRegionTo`'s `To` convention.
  - `path` is where a region dropped here ends up.
  - `line` is the drop indicator, in SVG units.
  - `label` is announced: `Into <container name or "the layout">, position <index + 1> of <n>`.
- `childPath(into: string, root: string, index: number): string` is `layout[i]` or `layouts.<ff>[i]` at the top, and `<into>.children[i]` otherwise. `insertAt` in `logic.ts` switches to it.
- `slots(drawn: RenderLayout, layout: Region[], root: string, moving?: string): Slot[]`.
  - It covers every position in the root's list and in each shown container's children, in tree order.
  - With `moving` set, it leaves out the one position that leaves `moving` where it is. Positions inside `moving`'s subtree stay, with `inside: true`, so a drag over its own child still finds a slot there and can show core's refusal. Every other slot has `inside: false`.
  - The indicator is a line across the container between two children (midway in the gap), or across the middle when the container is empty.
  - For `axis: "column"` the line runs horizontally; for `axis: "row"` it runs vertically.
- `slotAt(drawn: RenderLayout, slots: Slot[], x: number, y: number): Slot | null`, for `x`/`y` in SVG units.
  - It finds the deepest shown container (or the root) under the point, then the slot in it whose position is nearest along the container's axis.
  - Over a region that holds no children, it gives the slot before or after that region in its parent's list, depending on which half the point is in.
- `pathAfterMove(from: string, into: string, index: number, root: string): string` is the moved region's path, allowing for its removal shifting an index in `into`'s own path.
  - For example, `layout[0]` into `layout[2]` at 0 gives `layout[1].children[0]`.

Canvas behaviour:
- **Drag:**
  - Pointer down on an option, then a move of more than 4 px, starts a drag (`setPointerCapture`). The slots are computed with `moving` set to that path.
  - As the pointer moves, `slotAt` picks a slot and its indicator shows.
  - **Validity:** the first time a slot is hovered, a dry-run `getCore().edit(files, [op])` with `op = { op: "moveRegionTo", screen, path, to: slot.into, index: slot.index }` checks it. The result goes in a `Map` keyed `into|index` for that drag.
    - While pending, the indicator is neutral.
    - Refused: the indicator gets `canvas__drop--invalid`, and the live region says `Can't move here: <core's message>`.
  - Drop on an accepted slot: history `edit([op], { screen, region: pathAfterMove(...) })`. Drop anywhere else, or Escape, changes nothing, and the live region says `Not moved`.
  - The cache clears when `files` change.
- **Keyboard move mode:**
  - `M` on the focused option, or a "Move" button under the canvas (enabled when a movable region is selected), enters move mode on the selected region. The live region says `Moving <name>. Arrow keys choose a place, Enter moves it here, Escape cancels.`
  - Arrow keys step through the slots with `inside: false`, in order, showing the indicator and announcing `slot.label`. Each slot is checked as in a drag, and a refused one adds `— can't move here: <message>`.
  - Enter on an accepted slot moves it, as a drop does. Escape leaves with no change.
  - A list's item is not movable, as in the tree (`TreeRow.movable`).

- [ ] **Step 1: Write the failing unit tests** in `canvas.test.ts`.
  - `childPath` at the top, in an override and nested.
  - `pathAfterMove`: the example above; a move later in the same list; a move earlier; and "override", within `layouts.tablet`.
  - `slots`:
    - an empty container gets one slot;
    - with `moving`, its no-op slot is left out, and its own subtree's slots are kept with `inside: true`;
    - a row container's lines are vertical;
    - "override": the root slots' `into` is `layouts.tablet`, and their `path` is `layouts.tablet[i]`.
  - `slotAt`: points in each half of a leaf and inside an empty container.
  - Build a small `RenderLayout` by hand for these.
- [ ] **Step 2: Run** `corepack pnpm -F app test -- canvas`. Expected: FAIL.
- [ ] **Step 3: Implement** `canvas.ts`, then point `insertAt` at `childPath` and rerun the existing `logic` tests.
- [ ] **Step 4: Add drag and move mode** to `Canvas.tsx`.
- [ ] **Step 5: Extend `canvas.spec.ts`.**
  - Drag a region into a `row` container: the tree shows it there, the Source tab shows the YAML moved, and Mod+Z puts it back.
  - Drag a container onto its own child: `slotAt` gives an `inside` slot, the dry-run is refused, the indicator shows invalid during the drag, and nothing changes on drop.
  - Keyboard: select, `M`, arrows until the announced label names the target, Enter. The tree shows the move.
  - axe in move mode, in both themes.
  - Use `page.mouse` with explicit steps, so the drag is deterministic in all three browsers.
- [ ] **Step 6: Add a perf case** to `perf.spec.ts` under `runAtRunnerSpeed`: drag a region across the largest example screen's canvas with 20 mouse steps. Expected: no task of 100 ms or more.
- [ ] **Step 7: Run** the unit tests, `make ci web-test` and the full Playwright suite. Expected: PASS.
- [ ] **Step 8: Commit** `feat(app): drag regions on the canvas, or move them by keyboard`.

### Task 6: The palette, and the docs

**Files:**
- Create: `web/app/src/components/Palette.tsx`.
- Modify:
  - `Canvas.tsx` (the palette's drop path);
  - `Screens.tsx` (it renders `<Palette>` above the canvas);
  - `canvas.css` and `canvas.spec.ts`;
  - `docs/guides/browser.md`, `docs/guides/vscode.md` and `docs/guides/desktop.md`, each gaining an "Editing on the canvas" section;
  - `docs/specs/2026-11-29-visual-editing-design.md`, noting that Project 2 is built.

**Interfaces:**
- `Palette` takes:
  - `kinds: string[]` (`model.kinds`);
  - `onInsert(kind: string)`;
  - `onDragStart(kind: string, e: PointerEvent)`.
- It is `role="toolbar"`, `aria-label="Add a region"`, with one button per kind, labelled with the kind. Roving `tabindex` with Left and Right, as a toolbar does.
- **Activating a button** (click, Enter or Space) inserts a region of that kind where "+ Region" does: `insertAt(rows, selectedRow, root, layout.length)`. The value is `{ region: uniqueName(<all layouts>, kind), kind }`, and the new region is selected. This goes through history's `edit`.
- **Dragging a button** onto the canvas uses Task 5's slots with no `moving`.
  - Validity is a dry-run `insertRegion` with `path: slot.into, index: slot.index`.
  - A drop inserts there and selects `slot.path`.
- The live region says `Added <name>` after an insert.

- [ ] **Step 1: Write the failing e2e** in `canvas.spec.ts`.
  - Activate the palette's `action` kind (a kind in `registry.Kinds`) with the keyboard while a region is selected: a new `action` region follows it in the tree and is selected.
  - Drag `text` from the palette into an empty `section`: it lands inside it.
  - Mod+Z removes it.
  - axe with the palette shown.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** `Palette.tsx` and its wiring.
- [ ] **Step 4: Write the guides' "Editing on the canvas" section**, the same text in all three guides apart from each client's keys.
  - Cover select, label editing, drag and move mode, the palette, and undo and redo.
  - Give every keyboard path.
  - The desktop guide notes that undo in a text field stays the field's own.
- [ ] **Step 5: Note in the spec** that Project 2 is built, as Project 1's note does.
- [ ] **Step 6: Run** `make ci web-test`, the full Playwright suite, `make vscode-test` and `CI=1 make site`. Expected: PASS.
- [ ] **Step 7: Commit** `feat(app): a palette of region kinds, and the canvas in the guides`.

## Left to the builder

- **The canvas's styling**, within `web/app/src/tokens.css`: the hover state, the drop indicator's look and the palette's density.
- **Spatial arrow-key movement** between options, in place of tree order. It is not required; tree order is the ruling.
- **Desktop Cmd+Z:** the Tauri menu's predefined Undo may reach the page as a native `undo:` rather than a keydown. If the desktop's e2e or a manual check shows Mod+Z does nothing outside text fields, record it in the ledger. The fix (a custom Edit menu item sending a `menu-undo` event, like `menu-open`) belongs to a follow-up, and the toolbar buttons work meanwhile.
