# Plan 9: The Gallery Home Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Opening a project lands on a gallery: a Flows row, then one row per area of screen cards with wireframe thumbnails. It is fast at 300 screens, keyboard-navigable, and in every client.

**Architecture:**
- Core gains a batch `renderMany` so thumbnails render in batches from one copy of the project's files.
- The web app gets a `#/gallery` route and a `Gallery` view.
  - Cards render lazily as they near the viewport, through a per-model thumbnail cache.
  - Status pills, the filter and the lint marker are reused from the Screens view.
- Opening a project, the desktop menu and the e2e helpers land on the gallery.

**Tech Stack:** Go (core and the wasm bridge), TypeScript, Preact and `@preact/signals`, Vite, Vitest, Playwright with axe.

**Spec:** [`docs/specs/2026-11-29-visual-editing-design.md`](../specs/2026-11-29-visual-editing-design.md): Project 1, Testing focus, and *Rulings from the builder check* 1–7.

## Global Constraints

- Every new `.go`, `.ts`, `.tsx` and `.css` file has the AGPL SPDX header and `Copyright 2026 C65 LLC`.
- The repo is public: no local paths or usernames in committed files.
- **Core only:** the web app never draws a wireframe itself. Thumbnails are core's SVG, shown as `<img>` like `components/Wireframe.tsx` does.
- **`render` is unchanged.** `renderMany` is additive.
- **Long tasks:** no main-thread task of 100 ms or more at the CI runner's speed. Use `e2e/cpu.ts`'s `runAtRunnerSpeed` and the existing perf-spec pattern.
- **Accessibility:** axe finds nothing in light or dark, and every card has an accessible name.
- **Unchanged:** the browser, VS Code panel and desktop behaviour apart from the new home. Every existing e2e passes, updated only where it asserted the landing route.
- **Toolchain:**
  - Node 24 via fnm (`fnm use 24.22.3`);
  - pnpm only as `corepack pnpm` from `web/`;
  - Playwright always with `CI=1`.
- **Gate:** `make ci web-test` and the web app's Playwright suite. Run `make vscode-test` and `make desktop-test` when their files change.
- **Commits:** author `Don Albrecht <107735+dalbrecht@users.noreply.github.com>`, each ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Stage by name. Never force-push.

## Review Focus

1. **A 300-screen project.** The gallery opens and scrolls with no long task of 100 ms or more, and only cards near the viewport render. Owner: Task 3, `perf.spec.ts`.
2. **A screen that fails to render.** Its card shows the problem in place of a thumbnail, and every other card still draws. Owner: Task 1 (`renderMany` returns a per-screen error) and Task 3.
3. **Screens with no area, or an area the config lacks.** They appear in a last row and are never dropped. Owner: Task 3, `gallery.test.ts`.
4. **A file changed on disk.** A changed screen's thumbnail redraws, and other cards keep theirs. A changed `starboard.yaml` redraws them all. Owner: Task 3, `thumbs.test.ts`.
5. **A screen on no platform.** Its card shows "no form factor to draw" instead of a thumbnail. Owner: Task 3.

---

### Task 1: Core `renderMany`

**Files:**
- Modify:
  - `core/core.go`, adding `RenderMany`;
  - `internal/wasmbridge/bridge.go`, adding the `"renderMany"` entry and appending it to `Names`;
  - `internal/wasmbridge/bridge_test.go`, updating `TestNamesAreTheBridge`;
  - `web/core/src/protocol.ts` (`FnName`), `web/core/src/client.ts` (`StarboardCore.renderMany` and its call) and `web/core/src/types.ts`;
  - `docs/reference/core.md`, documenting the new function.
- Test: `core/core_test.go`, and `web/core/test/core.test.ts`.

**Interfaces:**
- Go: `RenderMany(f Files, reqs []RenderReq) ([]RenderResult, error)`.
  - `RenderReq{Screen, FormFactor string}`.
  - `RenderResult{Screen, FormFactor, SVG, Error string}`.
  - The results come back in request order.
  - A screen that fails sets `Error` (the message `Render` would return) and an empty `SVG`. The call fails only when the project itself cannot load.
  - A `""` form factor means the screen's first, as `Render` does.
- JSON: `{screen, formFactor, svg, error}`.
- TS: `renderMany(files: Files, reqs: {screen: string; formFactor: string}[]): Promise<RenderResult[]>`, with `RenderResult` in `types.ts`.

- [ ] **Step 1: Write the tests.**
  - Go `TestRenderManyMatchesRender`: for every travel-app screen at its first form factor, `RenderMany`'s SVG equals `Render`'s, byte for byte.
  - Go `TestRenderManyKeepsGoingPastABrokenScreen`: an unknown screen ID gives that entry an `Error` and no `SVG`, and the other entries still render.
  - TS `core.test.ts`: `renderMany` over the example equals per-screen `render` through the wasm.
  - The `Names` drift test updated.
- [ ] **Step 2:** Run `go test ./core/... ./internal/wasmbridge/...` and `corepack pnpm -F @c65llc/starboard-core test` (from `web/`). Expected: FAIL.
- [ ] **Step 3:** Implement. Load the project once, then render each request.
- [ ] **Step 4:** Run `make ci web-test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(core): renderMany draws many wireframes from one load of the project`.

### Task 2: The `#/gallery` route and landing on it

**Files:**
- Modify:
  - `web/app/src/router.ts`: a `{name: "gallery"}` route; `#/gallery` parses to it, and `hrefFor` gives it;
  - `web/app/src/store.ts`: after an open, `navigate({name: "gallery"})`;
  - `web/app/src/App.tsx`: renders a placeholder `Gallery` view for the route, which Task 3 fills;
  - `web/app/src/components/AppHeader.tsx`: a **Gallery** navigation link, first, marked current on `#/gallery`;
  - `web/app/e2e/helpers.ts`, `openExample` and any spec that asserted the landing route `#/screens`;
  - `web/vscode/src/panel.ts` and `package.json`: the **Starboard: Open Gallery** command (`starboard.openGallery`), routing a panel to `#/gallery`.
- Test: `web/app/test/unit/router.test.ts`, `web/vscode/test/integration/suite/panel.test.ts`.

**Interfaces:**
- Produces `Route` `{name: "gallery"}` and `hrefFor({name: "gallery"}) === "#/gallery"`.
- `#/` stays the Open route, and the brand link still goes there.

- [ ] **Step 1: Write the tests.**
  - Router: `#/gallery` round-trips through `parseRoute` and `hrefFor`. `#/` is still `open`.
  - E2e (`open.spec.ts`): **Explore the example project** lands on `#/gallery`, and the header shows Gallery as current.
  - VS Code (`panel.test.ts`): Open Gallery opens a panel at `#/gallery`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The desktop menu opens go through `store.ts`'s open path, so they land on the gallery with no change of their own. Check that this is so.
- [ ] **Step 4:** Run the gate and `make vscode-test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(app): a gallery route, the home a project opens to`.

### Task 3: The gallery view

**Files:**
- Create:
  - `web/app/src/views/Gallery.tsx`;
  - `web/app/src/views/gallery.css`;
  - `web/app/src/gallery/rows.ts`, the pure row building;
  - `web/app/src/gallery/thumbs.ts`, the thumbnail cache and batch queue.
- Modify:
  - `web/app/src/screens/logic.ts`: export the filter predicate `matches(s, query)` as `screenMatches`, and use it in `listRows`;
  - `web/app/src/views/Screens.tsx`: move `StatusPills` to `web/app/src/components/StatusPills.tsx`, and export the `withErrors` computation as a hook or function the gallery reuses.
- Test:
  - `web/app/test/unit/gallery.test.ts` (rows);
  - `web/app/test/unit/thumbs.test.ts` (cache and queue);
  - `web/app/e2e/gallery.spec.ts`;
  - a new case in `web/app/e2e/perf.spec.ts`.

**Interfaces:**
- `galleryRows(model: Model, query: string): GalleryRow[]`, with `GalleryRow = {area: string; named: boolean; screens: Screen[]}`.
  - Rows follow `model.areas` order.
  - Screens with no area, or an area the config lacks, come last in one row with `named: false`.
  - Screens keep registry order, filtered by `screenMatches`.
- `thumbKey(screen: Screen, configText: string, formFactor: string): string`. It is built from the screen's model entry (JSON with every numeric `line` field removed, at any depth: the screen's, its regions', nav items' and edges'), a hash of `starboard.yaml`'s text and the form factor (spec ruling 3). Source locations must not count, or adding a line above a screen would redraw it although its drawing is unchanged.
- `createThumbs(core: Pick<StarboardCore, "renderMany">): Thumbs`:
  - `want(key, screen, formFactor): void` queues a request;
  - `get(key): {svg?: string; error?: string} | undefined`;
  - a signal that changes when results land;
  - queued wants are flushed as one `renderMany` per frame. Batches hold at most `THUMB_BATCH = 12`.
  - Results are cached by key. A key never asked for again is evicted when the model changes.
- **The view:**
  - **Flows row first:** a card per flow showing its title, its step count and a **Walk through** link to `#/flows/<id>/walk`.
  - **Area rows:** each a heading, then cards. A card is a link to `#/screens/<id>` with:
    - the thumbnail (an `<img>` of the SVG data URL, as `Wireframe.tsx` shows it), or a placeholder of the same aspect ratio, or the error, or "no form factor to draw";
    - the title, the ID and `StatusPills`;
    - the error marker when the screen is in `withErrors`;
    - proposed screens drawn dashed.
  - **The filter box:** labelled **Filter screens**, as in the Screens list.
  - **Keyboard:** the cards are one Tab stop, and the arrow keys move between cards across and between rows (roving tabindex, as the app map's nodes do). Enter opens a card.
  - **Accessible name:** title, ID, then the status as `StatusPills` reads it.
  - **Lazy loading:** an IntersectionObserver (`rootMargin` of one viewport) calls `want` for cards near view.
  - **No screens:** the empty state offers **New screen**, through the existing `NewScreen` component.

- [ ] **Step 1: Write the tests.**
  - `gallery.test.ts` (Review Focus 3): rows follow `areas` order; `area: ""` and an unknown area land in the last row with `named: false`; the filter `status:proposed` keeps only proposed screens; an empty query keeps all.
  - `thumbs.test.ts` (Review Focus 4), with a fake core:
    - 30 wants make three `renderMany` calls of at most 12;
    - the same key twice renders once;
    - changing one screen's entry changes only its key;
    - changing the config text changes every key;
    - an `error` result is cached and returned.
  - `gallery.spec.ts`, on the example:
    - lands on the gallery, with the Flows row first, then the area rows in config order;
    - a card opens its screen;
    - the arrow keys move focus across cards, and Enter opens one;
    - the filter narrows the cards;
    - axe finds nothing in light or dark;
    - CSP violations are zero;
    - Review Focus 2: a screen with a broken layout, made through the test hook, shows its error on its card while the others draw;
    - Review Focus 5: a screen on no platform shows the note.
  - `perf.spec.ts` (Review Focus 1), at runner speed: the 300-screen project's gallery opens and scrolls to the bottom with no long task of 100 ms or more, and the number of rendered thumbnails stays well under 300 before scrolling.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the gate, the full Playwright suite and `make desktop-test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(app): the gallery: flows, then screens by area as thumbnails`.

### Task 4: Docs

**Files:**
- Modify:
  - `docs/guides/browser.md`: a **Gallery** section, as the first thing you see, covering the cards, the filter, the keyboard and the flows row;
  - `docs/guides/vscode.md`: the Open Gallery command;
  - `docs/guides/desktop.md`: opening lands on the gallery;
  - the spec's status line: Project 1 built.

- [ ] **Step 1:** Write the docs in the guides' existing voice.
- [ ] **Step 2:** Run `CI=1 make site` (the docs build, link check and site e2e). Expected: PASS.
- [ ] **Step 3:** Commit `docs: the gallery`.

---

## Done means

- Every Review Focus test exists and passes.
- In the browser, the desktop app and the VS Code panel, opening `examples/travel-app` shows the gallery, and a card opens its screen.
- `make ci web-test`, the Playwright suite, `make vscode-test` and `make desktop-test` pass. CI is green on the PR, and Codex is clean.
