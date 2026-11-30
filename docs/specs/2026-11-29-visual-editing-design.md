# Visual editing: the gallery, direct manipulation and Airframe theming

*Status: approved by the owner, 2026-11-29. The decisions below are theirs
from the conversation. Projects 1 (the gallery) and 2 (direct manipulation) are built. Where this document fills a gap, it says it is the
author's call. It amends [the Starboard design](2026-11-26-starboard-design.md):
see "What this changes" below.*

## Intent

Starboard was built for a reference that people and agents edit as text.
Two more groups now work in it directly:

- **Designers** lay out screens visually, rough out prototypes and hand
  them to developers.
- **Product people** walk the flows to validate the app, revise screens,
  and hand the revisions to developers.

Both work on a canvas, not in YAML. Starboard stays the handoff: every
visual change lands as the same plain-text change a developer would make
to `screens.yaml`, so it is reviewable in a pull request, linted in CI and
readable by agents. That is why this belongs in Starboard rather than in a
separate design tool.

## Goals

The work splits into three projects, built in this order. Each has its own
plan and pull requests.

1. **A gallery home.** Opening a project shows rows by area, each a strip of
   screen thumbnails, and a click opens a screen. Product people reach the
   flows from it in one click.
2. **Direct manipulation, structure-first.** On a screen's wireframe:
   - click a region to select it;
   - click a label to edit it in place;
   - drag to reorder regions or move one into another container;
   - drop a new region from a palette of region kinds.

   Every gesture is a core edit op: undoable, linted and written as clean
   YAML. Keyboard and screen-reader users get an equivalent for every
   gesture.
3. **Airframe-themed wireframes.** When the project links an Airframe design
   system, wireframes keep their shapes, but colours, type, spacing and
   radii come from the design system's built token values. A switcher
   chooses light or dark and the density.

## Non-goals

- **Free placement** (positioning anything anywhere, Figma-style). It would
  break how one reference adapts to every form factor. It may be looked at
  later.
- **Component-faithful mockups** (each region drawn as the matching Airframe
  component). This is the later step after project 3.
- **A canvas or WebGL renderer.** SVG from core stays the one renderer. A
  canvas renderer is a possible later step if screens ever outgrow it.
- **A design system outside the project folder.** The link names a path
  inside the opened project.
- **Collaboration features:** live multi-user editing, comments and
  presence.

## Anti-goals (failure even if it works)

- **Two renderers.** The picture a designer edits must be the picture core
  renders for the CLI and CI. The web app never draws a wireframe itself.
- **A canvas edit that writes YAML a developer wouldn't.** Gestures produce
  the same edit ops the inspector does, so the diff is the clean, formatted
  change.
- **A gesture with no keyboard equivalent.** Direct manipulation must not
  make the app less accessible than it is today.
- **A slow home.** The gallery for a 300-screen project must stay under the
  existing 100 ms long-task budget, at the CI runner's speed.

## What this changes in the Starboard design

- The original design's non-goal "visual styling, colour, typography and
  final copy; wireframes show structure only" is reversed for projects that
  link a design system (project 3). Without a link, wireframes stay neutral,
  as today.
- The app's first view after opening a project becomes the gallery,
  `#/gallery` (project 1). The Screens list, Flows and App map stay, one click away.

## Approaches considered

1. **Core's renderer, made interactive (chosen).**
   - Thumbnails, the canvas and theming all come from the SVG core already
     draws.
   - Core tags each drawn region with its path.
   - The web app lays a transparent hit layer over the SVG for selection,
     drop targets and in-place label editing, and turns each gesture into a
     core edit op.
   - Theming is one new render input: the design system's resolved values
     for a mode.
   - This keeps one source of truth, and core already has the edit ops.
2. **A second renderer in the web app (HTML and CSS).** Drag and drop would
   be natural, but the picture would drift from core's, and every layout fix
   would be made twice. Rejected by the anti-goal "two renderers".
3. **A canvas or WebGL editor.** It is fast for huge screens, but heavy,
   hard to make accessible, and solves a scale problem Starboard doesn't
   have. Deferred (see Non-goals).

## Design

### Shared

- Every client gets this: the web app, the VS Code panel and the desktop
  app, since all three run `web/app`'s views. In the VS Code panel, edits
  still go through the extension's checked write path.
- **Renderer contract.** Core's `render` output is the only picture. Changes
  to it are additive and opt-in, so the CLI's existing output is unchanged
  byte for byte unless asked:
  - region paths (project 2);
  - a theme (project 3).

### Project 1: the gallery home

- **Route and navigation.**
  - A new route `#/gallery` is the project's home: opening a project lands
    there, where today it lands on `#/screens`.
  - `#/` stays the Open screen, so the brand link still leads back to it to
    switch projects.
  - The header's navigation gains **Gallery**, first.
  - Screens, Flows and App map stay as they are.
- **Layout.**
  - One row per area, in `starboard.yaml`'s `areas` order. Screens with no
    area come last, in a row labelled as having none, as the app map's
    lanes do (author's call).
  - Each row is a horizontal strip of cards that wraps on narrow windows.
  - A card shows the screen's wireframe thumbnail (its first form factor),
    its title and ID, and its status by platform as small badges.
  - A proposed screen's card is drawn dashed, as on the map.
- **Thumbnails.**
  - Core's `render` draws each thumbnail at the screen's first form factor.
  - A thumbnail is rendered only when its card scrolls near the viewport
    (IntersectionObserver) and is cached per model.
  - A placeholder of the right aspect ratio holds the space until then.
  - Rendering goes through core's worker in batches, so no main-thread task
    reaches 100 ms.
  - A screen that fails to render shows its lint state instead of a
    thumbnail.
- **Interaction.**
  - Clicking a card opens the screen (`#/screens/<id>`).
  - A filter box narrows the cards by ID, title or status, as the Screens
    list's filter does (`status:proposed`).
  - The keyboard moves across the grid with the arrow keys (roving
    tabindex), and Enter opens a card.
  - Every card has an accessible name: title, ID and status.
- **Flows from the gallery.** Above the area rows, a Flows row shows one card
  per flow: its title, its step count and a **Walk through** link to
  `#/flows/<id>/walk`. One click takes product people to a flow (author's
  call).
- **Empty project.** With no screens yet, the gallery offers **New screen**,
  as the Screens view does.

### Project 2: direct manipulation (outline; detailed in its own plan)

- **Core.** `render` can also return each region's path (for example
  `layout[2].children[0]`) and its bounds, alongside the unchanged SVG. The
  SVG is still shown as an `<img>` (builder-check ruling 8).
- **The canvas.** The screen view's wireframe becomes interactive.
  - A hit layer maps pointer events to region paths.
  - Selecting a region syncs with the inspector and the region tree, which
    stay as they are.
  - A label is edited in place (the `set` op).
  - Dragging shows where a region would land, and an invalid target (core
    refuses the move) is shown before the drop (`moveRegion`).
  - A palette of region kinds (`model.kinds`) drops new regions
    (`insertRegion`).
  - Undo and redo apply to these edits.
- **Keyboard.** Every gesture has a keyboard path, as the region tree has
  today:
  - select with Tab or the arrow keys;
  - Enter to edit a label;
  - a move mode with the arrow keys and Enter;
  - insert from the palette by keyboard.

### Project 3: Airframe-themed wireframes (built; outline kept)

Built. The design and the rulings are in
[Plan 11](../plans/2026-11-29-plan-11-airframe-theming.md), and the user
guide is [Theming wireframes with a design system](../guides/design-systems.md).
The outline below is the original intent.

- **Link.** `starboard.yaml` gains an optional `design:` path to an Airframe
  project inside the project folder, for example in a monorepo or as a git
  submodule. Starboard reads Airframe's built JSON contract (each token's
  resolved value per mode key) from that project's build output. It never
  runs Airframe.
- **Mapping.** A fixed mapping from wireframe roles to token roles: surface,
  text, accent, border, spacing scale, radius and type scale. It is
  configurable in `starboard.yaml` under `design:`, so a project can point a
  role at its own token names.
- **Render.** Core's `render` takes the resolved values for the chosen mode.
  A switcher in the app chooses light or dark and the density.
- **Lint.**
  - A `design:` path that is missing, or has no built contract, is a
    finding.
  - So is a mapped token the contract lacks.

## Testing focus (project 1)

1. **A 300-screen project.** The gallery opens and scrolls with no
   main-thread task of 100 ms or more at the CI runner's speed. Only the
   visible thumbnails render.
2. **A screen that fails to render**, because its layout is broken. Its card
   shows the problem, and the rest of the gallery still draws.
3. **Areas.** Rows follow `areas` order, and screens with no area or an area
   the config lacks still appear, never dropped.
4. **Keyboard and screen readers.** The grid is one Tab stop with arrow-key
   movement, cards are named, and axe finds nothing in both themes.
5. **A file changed on disk** (another editor, or the desktop app's
   watcher). The gallery and its thumbnails refresh for the screens that
   changed.

## Delivery

- **Plan 9:** the gallery home.
- **Plan 10:** direct manipulation.
- **Plan 11:** Airframe-themed wireframes.

Each lands as its own PR (or stack) through the usual review. The site's
guides are updated with each.

## Rulings from the builder check

A fresh reader planned from this document and asked these questions. Each
is settled here as the author's call.

1. **Routes.** The gallery is `#/gallery` and `#/` stays the Open screen
   (see Project 1).
   - These all land on `#/gallery` after an open: `store.ts`, the desktop
     menu and the e2e helpers.
   - The VS Code panel keeps routing to the view its command names, and
     gains an **Open Gallery** command.
2. **Batch rendering.** Core gains `renderMany(files, [{screen,
   formFactor}])`, which returns each SVG or that screen's error. It is
   additive: `render` is unchanged. The project's files are then sent to the
   worker once per batch, not once per thumbnail.
3. **The thumbnail cache** is keyed by:
   - the screen's own entry (its registry entry, read from the model);
   - the text of `starboard.yaml`;
   - the form factor.

   Changing a screen redraws only that screen. Changing `starboard.yaml`
   redraws every thumbnail.
4. **A screen on no platform** shows the same "no form factor to draw" note
   as the Screens view, in place of a thumbnail.
5. **Status badges** reuse the Screens view's `StatusPills`, including how
   it collapses a status every platform shares. The card's accessible name
   uses the same text.
6. **The filter.** The Screens list's filter predicate is split from its row
   layout so the gallery reuses the same matching. `status:proposed` works
   the same way in both.
7. **Lint errors.** A card whose screen has errors carries the same marker
   the Screens list shows (`withErrors`).
8. **Project 2: how the hit layer works.**
   - The wireframe stays an `<img>`. Displaying it as an image means text in
     it can never run as script, and that was a deliberate security
     decision.
   - Core returns each region's path and bounds alongside the SVG.
   - The hit layer is HTML laid over the image: focusable, keyboard-reachable
     elements positioned from those bounds.
   - Selection is highlighted by path, not by name, because region names can
     repeat.
9. **Project 3.** `render` and `renderMany` take an optional theme: the
   resolved values for a mode and density. The thumbnail cache key gains
   the mode and density, and also covers the design system's contract
   (a hash of its text, or of its resolved values). Otherwise rebuilding
   the design system leaves stale thumbnails. The contract file is also
   among the files sent to `renderMany`.

## Left to the builder

- **The gallery's styling**, within the app's existing tokens
  (`web/app/src/tokens.css`) and its current look.
- **Thumbnail size and how many fit per row.**
- **Cache invalidation details for thumbnails**, as long as a changed screen
  redraws and unchanged ones don't.
