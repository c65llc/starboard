---
title: "Editing in the browser"
description: "Open a project in Starboard's web app to browse its screens, flows and app map, walk through flows, and edit with the same rules as the CLI."
---

# Editing in the browser

Starboard's web app, at
[starboard.uijig.com/app](https://starboard.uijig.com/app/), opens a
project folder from your disk and shows the reference as pages you can click
through: wireframes, flows, the app map and the lint findings. It runs the
same core as the `starboard` command, compiled to WebAssembly, so it lints,
formats and draws exactly as the CLI and CI do.

Nothing leaves your device: there is no account, no server and no
telemetry. Only if you set up the [Agent panel](../agent-panel/) does the app send anything: the project's files go to the AI provider or coding agent you chose, as the agent reads them. Once loaded, the app works offline. (The website around it,
starboard.uijig.com's landing page, docs and blog, counts visits with
Cloudflare Web Analytics, which sets no cookies; the app does not.)

## Open a project

Choose **Open Folder…** and pick the folder holding `starboard.yaml`, or
drop the folder on the page. **Open Example Project** opens
`examples/travel-app`, bundled with the app, without touching your disk.

What the app can do depends on the browser:

- **Chrome, Edge and other Chromium browsers** open the folder read-write.
  Edits are saved straight into your files, and the folder is listed under
  **Recent**. After a reload, the browser asks for permission again.
- **Safari and Firefox** open the folder view only. You can browse, lint
  and preview everything, and edit; your changes collect under **Not saved
  to disk**, and **Download changes** gives you the changed files to copy
  into the project.

## What you see

An open project fills one window: a sidebar on the left (each view's list:
the screens, the flows, the recent projects on the start screen), one
toolbar, and a pane on the right for the **Inspector** and the **Agent**,
each shown or hidden with its toolbar button. The toolbar starts with the
project menu, the project's name: **Open Folder…**, the recent projects,
**About Starboard** (the version, the license and the docs' and source's
addresses) and **Close Project** (Shift+Cmd+W in the desktop app), which
goes back to the start screen. Next come the view switcher and the
problems count, which opens the lint panel under Screens.

- **Gallery:** the first thing you see when a project opens, and the first
  view in the toolbar's view switcher. A
  **Flows** strip comes first: one card per flow, with its title, its step
  count and a **Walk through** link. The strip scrolls sideways, so a long
  list of flows never pushes the screens down. Below it is one row per
  area, in the order `starboard.yaml` lists them; screens with no area, or
  an area the config does not list, come last. Each card shows the
  screen's wireframe for its first form factor, its title and ID, its
  status pills, and an **error** marker if lint found errors on it. A
  proposed screen has a dashed border. A screen on no platform shows a
  note instead of a wireframe. Wireframes are drawn as a card comes near
  view, so a project with hundreds of screens still opens at once. Click a
  card to open its screen. **Filter screens** narrows the cards the way the
  screen picker does: words match the ID or title, and
  `status:proposed` shows the proposed screens. The cards are one Tab stop:
  the arrow keys move between them, Home and End go to the first and last,
  and Enter opens one. The Walk through links are a Tab stop of their own,
  with the same keys. A project with no screens offers **New screen**.
- **Screens:** each screen's wireframe for every form factor, its region
  tree, its fields, and the flows and links that use it. The wireframe is
  fitted to the window; **Canvas zoom** above it draws it larger or
  smaller, and Walk through and Play keep the zoom you choose. The
  sidebar is the
  **library** of what you can put on a screen (see
  [Editing on the canvas](#editing-on-the-canvas)). To switch screens, use
  the **screen picker** at the start of the bar above the canvas, or press
  **Cmd+P** (**Ctrl+P**): it lists every screen by area, filters as you
  type (the ID or title, or `status:proposed`), and Enter opens the one
  highlighted. **New screen…** is at its foot and in the project menu; a
  screen made there starts as `proposed`. **Rename or remove**, in the
  inspector, changes a screen's ID, with every link and flow that names it,
  or removes the screen, after saying what would then point at nothing.
  Undo takes either back.
  `#/screens/<id>` links still open a screen directly. A screen with
  [states](../../reference/screens-yaml/#screen-states) has a **State**
  menu above its wireframe (beside the zoom in the desktop app) that draws
  it in another state, showing only the regions in it; it opens in the
  first. A region the state hides cannot be selected on the canvas, but
  stays in the region tree.
- **Play:** the **Play** link beside a screen's wireframe opens the screens
  as a clickable prototype, starting on that screen in its first state
  (`#/play/<id>`). Click a region to do what its `to` or its first `tap`
  entry says: go to a screen, open one, go back, or switch state. **On
  this screen** lists everything the screen offers, every trigger
  included, as buttons; `key:` triggers answer their keys and `after:`
  triggers with a delay in `ms` or `s` fire on their own. A change moves
  with the [transition](../../reference/screens-yaml/#transitions) the link
  names, or its presentation's default in `design.transitions`, as the
  linked design system's tokens time it; with none, it cuts. **Reduce
  motion**, on when the system asks for less motion, plays the tokens'
  `motion: reduced` values, or cuts when the design system has none. Play
  writes nothing.
- **Flows:** each flow with its diagram drawn and its references
  clickable, in two modes: **Edit**, the Markdown beside the diagram, and
  **Walk through**, a storyboard of the steps, each showing its screen with
  the step's region highlighted, in the state the step's reference names
  (`@cart.main~filled`). The region is the first one the step names, and
  **Leads to** follows its link. A flow with no steps yet starts with
  **Add the first steps**: choose the screen and region each step uses, say
  what the person does, and Starboard writes the numbered steps and the
  diagram, and starts the flow on the first step's screen. Changes save as
  you type. **Delete flow…** deletes the flow's file, which is yours, so
  Starboard first looks in git for the file as it is now. When git doesn't
  have it, Starboard asks you to commit first. When it can't tell (the
  project is a folder inside a larger repository, **Allow Git access** is
  off, or you picked the folder in a browser that can't write to it), it
  says so and leaves the choice to you. Undo brings the flow back while the
  project is open.
- **Links:** **Navigates to** takes the ID of a screen. For an ID no screen
  has, it says so under the field and offers the IDs you may have meant, or
  to create the screen: that registers it and links to it in one change.
- **App map:** every link between screens, one line for each pair of
  screens, labelled with the region that navigates or with how many links it
  stands for. Select a screen to see its links
  in and out. **Find a screen**, in the map's header, lists the screens whose
  ID or title contains what you type (ID matches first); choose one, with
  the arrow keys and Enter or with a click, to select it, move keyboard
  focus to it and scroll it to the middle of the map. Escape clears the box
  and keeps the selection. Find lists at most 20 screens, says how many
  matched in all, and tells you when more are hidden so you can keep typing
  to narrow them. Find lists only the screens the platform and
  proposed filters show. **Focus** (All, 1 step, 2 steps; 1 step at
  first) shows only the centred screen and the screens within that many
  links of it, either way; it is in the sidebar, with the filters. **Focus
  moves** says what moves the centre: **When I choose a screen** (a click, Space, a link in the panel, a Find
  result) or **With every arrow key too**. Under the first the arrow keys
  select without moving the centre. **All screens**, or Escape, shows the
  whole map; Back returns to the focused view. Both settings are
  remembered in this browser, and the address holds the view
  (`#/map/<screen>?steps=1`), so a shared link opens the same view.
  **Zoom**, in the header: **−**, the zoom as a percentage, **+**, **Fit**
  (the whole map in the box, down to 25%) and **100%**. On the map, `+` or
  `=` zooms in, `-` out, `0` shows 100% and `f` fits; Ctrl or ⌘ with the
  scroll wheel, or a trackpad pinch (in Safari too), zooms around the
  pointer, and dragging the map's background pans it, as the scroll wheel
  and scrollbars do. The arrow keys still move between screens. A new
  view opens at 100% with the centre in the middle, or fitted if the
  map or the neighbourhood is larger than the box, but never below 35%: a
  larger map opens on the screen most flows start from (a root screen, if
  several tie). A map with more than twice as many lines as screens opens focused on
  that screen's links, unless Focus is **All**; **All screens** shows the
  rest. A new view
  is the map first shown, a pick that re-centres it, or Back, Forward or
  a pasted address to a focused view. A pick under Focus **All**, a change
  of level or filter, and **All screens** keep the zoom and bring the
  selection into view. The zoom is not remembered. See
  [The app map and flows](../../concepts/map-vs-flows/).
- **Problems:** the count of errors and warnings, always in the header.
  Click it to list the findings over the view you are in, those about that
  screen, flow or widget first; Escape or **Close** leaves the view as it
  was. Each finding opens the screen or flow it is about. An edit made in
  the app writes the generated pages with the source, so it never leaves
  them stale. **Fix automatically**, shown when there is something to fix,
  formats the sources and regenerates the generated pages,
  as `starboard lint --fix` does.

## Editing on the canvas

On a screen's layout tab the wireframe is a canvas: you edit it where you
see it. The region tree and the inspector beside it stay in step with
whatever you do there, and every change is one edit, through the core and
the formatter, as every edit is.

- **Select.** Click a region, or Tab to the canvas and use the arrow keys
  (they go in tree order; Home and End go to the first and last). The
  region is selected in the tree and the inspector. Escape, or a click on
  the empty canvas, clears the selection.
- **Edit properties.** The inspector has a control for each property of the
  screen or region: menus of screens, states and regions, lists you add to,
  and check boxes. **Name** renames the region, and the screen's
  interactions and the flows that point at it follow. A field saves when you leave it or press Enter. One that
  cannot be saved keeps what you typed and says why. **Interactions** builds
  each one from *When* and *Then*, and saves it once it has everything it
  needs; until then it is kept while you look elsewhere. **Edit screen as
  code** and **Edit region as code** hold the same properties as the file has
  them.
- **Edit a label.** Double-click a region, or select it and press Enter.
  Type the new label and press Enter to keep it; Escape drops it.
- **Move a region.** Drag it: the line shows where it would land, and
  where the core would refuse it, turns red and dotted, with the core's
  reason written beside it (a region cannot go inside itself). Release to drop, or press Escape to put it
  down. From the keyboard, select the region and press M, or choose
  **Move**; the arrow keys step through the places it can go, Enter drops
  it there and Escape cancels. Each place is announced.
- **Add from the library.** The sidebar lists what you can place:
  **Widgets**, the project's own (`widgets:` in `screens.yaml`), with those
  linked to the design system's tokens under **Airframe** (see
  [Widgets](../../reference/screens-yaml/#widgets)), and **Regions**, the
  built-in kinds grouped as Layout, Navigation, Content and Controls. Each
  shows a small drawing of its regions and, for a widget, how many it has.
  **Search** (Cmd+F or Ctrl+F from the editor; Escape clears it) matches
  the name, title, kind, description and source, such as `airframe` or
  `built-in`. The list is one Tab stop: Up and Down move along it, Right
  and Left open and close a section, and Enter, Space or a double-click
  adds the item right after the selected region, or at the end of the
  layout if nothing is selected, and selects it. A widget is added as an
  instance (`widget: <id>`). Or drag an item onto the canvas: it lands
  where the line shows, by the same rules as a move. A layout is a flow of
  regions, so an item goes before, after or inside a region, never at a
  point you choose.
- **Undo and redo.** **Ctrl+Z** (**Cmd+Z** on macOS) undoes the last
  change, on any screen of the app, back to 100 changes. A change to a
  layout goes back to the screen and form factor it was made on, and
  puts the selection back where it was; **Ctrl+Shift+Z**
  (**Cmd+Shift+Z**, or **Ctrl+Y**) redoes it. The **Undo** and **Redo**
  buttons above the canvas do the same. In a text field (a label being
  edited, the inspector's fields) the field's own undo comes first.

## Wireframe theme

If `starboard.yaml` links an Airframe design system, a "Wireframe theme"
control picks a mode for each axis, or Neutral, and the gallery, the canvas,
the screen pages, the reference previews and the flow walkthrough storyboard
follow it. The app remembers your choice for each design. See
[Theming wireframes with a design system](../design-systems/).

## Editing

The screen editor changes fields and the region tree through forms, with
the wireframe redrawn as you go. The flow editor changes the Markdown,
with the diagram redrawn as you type.

Every edit goes through the core, then the formatter, before it is written,
so what lands on disk is exactly what `starboard fmt` would write, and
lint runs again after each change. The app only writes `starboard.yaml`
and files in the content root. If a file changed on disk since the app read
it, the app reloads it instead of overwriting it.

The app does not run git: commit its changes as you would your own, and CI
checks them like any others.
