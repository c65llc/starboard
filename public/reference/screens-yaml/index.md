---
title: "screens.yaml"
description: "Every field of the screen registry, and every region kind with the wireframe Starboard draws for it."
---

# screens.yaml

`screens.yaml`, in the content root (`docs/flows/` by default), is the
**registry**: every screen, its layout, and the screen files deliberately
left out. Its JSON Schema is
`https://starboard.uijig.com/schema/v1/screens.json` (see
[JSON Schemas](../schemas/)); a problem with it is reported as
[schema-invalid](../../rules/schema-invalid/), or under a more specific
rule named below.

From `examples/desktop-notes`:

```yaml
screens:
  library.main:
    title: Library
    # ...
unmapped:
  - path: src/macos/Notes/QuickLookWindow.swift
    reason: a floating preview of the note selected in library.main#notes, not a screen
```

| Key | Value |
| --- | --- |
| `screens` | The screens, keyed by screen ID. |
| `widgets` | Reusable region trees, keyed by widget ID. See [Widgets](#widgets). |
| `unmapped` | Files that match a platform's `screenFiles` but are deliberately not screens, each with a `path` and a `reason`. A file listed here must not also be claimed by a screen ([unmapped-and-claimed](../../rules/unmapped-and-claimed/)). |

`starboard fmt` sorts screens by their area's place in `areas`, then by ID,
and writes each field in the order of the tables below.

## Screens

A screen ID is two or more dot-separated parts, each of lowercase letters,
digits and hyphens starting with a letter: `trip.timeline`,
`auth.sign-in` ([id-invalid](../../rules/id-invalid/),
[duplicate-screen](../../rules/duplicate-screen/)).

| Field | Required | Value |
| --- | --- | --- |
| `title` | yes | The screen's name for people. |
| `area` | yes | One of `areas` in `starboard.yaml` ([unknown-area](../../rules/unknown-area/)). |
| `purpose` | no | One sentence on what the screen is for ([missing-purpose](../../rules/missing-purpose/) warns without it). |
| `presentation` | yes | `root`, `push`, `tab`, `sheet`, `dialog`, `window` or `route` ([unknown-presentation](../../rules/unknown-presentation/)). |
| `status` | no | `shipped` (the default) or `proposed`, or a mapping of platform to either. See [Status](../../concepts/status/). |
| `platforms` | no | The platforms the screen is on. Default: every configured platform ([unknown-platform](../../rules/unknown-platform/)). |
| `platformNote` | with a `platforms` subset | Why the screen is not on every platform ([platform-note-missing](../../rules/platform-note-missing/)). |
| `formFactors` | no | The form factors the screen is drawn at, when it is not at every one of its platforms': a filters sheet that only phones have is `[web-narrow]`. Wireframes, captures and the editor draw it only there, a `layouts` override at any other is reported, and [edge-parity](../../rules/edge-parity/) does not expect links to it elsewhere ([unknown-form-factor](../../rules/unknown-form-factor/)). Default: every form factor of its platforms. |
| `states` | no | The states the screen can be in, such as `[empty, filled]`: lowercase letters, digits and hyphens, each once. The first is the one the screen opens in, and the one its wireframe draws. A region's `in` shows it only in some states ([state-unknown](../../rules/state-unknown/)). See [Screen states](#screen-states). |
| `files` | no | Per platform, the source files that implement the screen: exact paths from the project root, not patterns. Each must exist unless the screen is proposed on that platform ([file-missing](../../rules/file-missing/)). Two screens may claim the same file. |
| `screenshots` | no | Per platform, one screenshot: an exact path from the project root ([screenshot-missing](../../rules/screenshot-missing/)). The catalog shows it beside the wireframes. |
| `comp` | no | The design comp the screen is built to match: an exact path from the project root to an image (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`) or an HTML board (`.html`, `.htm`), or a mapping of form factor to one ([comp-unreadable](../../rules/comp-unreadable/), [unknown-form-factor](../../rules/unknown-form-factor/)), or `pending` while it is still to be made. Once one screen in an area has a comp, every shipped screen in it should ([comp-missing](../../rules/comp-missing/)); a pending one is not reported. Per-form-factor entries may also name a design frame or board and its committed PNG; see [Figma comp sources](#figma-comp-sources) and [Penpot comp sources](#penpot-comp-sources). The catalog shows the local file. |
| `fidelity` | no | How the build compares with the comp, as last judged: `matched`, `drifted` or `waived`. Needs `comp`. Starboard records it; it does not measure it. |
| `fidelityNote` | with `fidelity: waived` | Why the build may differ from the comp. |
| `layout` | no | The default layout: a list of regions. |
| `layouts` | no | Layouts for particular form factors, keyed by form factor. Each replaces the whole default layout for that form factor ([unknown-form-factor](../../rules/unknown-form-factor/)). |

A screen whose `presentation` is `sheet` or `dialog` is drawn over a dimmed
generic screen, and a `window` gets window chrome.

## Figma comp sources

A per-form-factor comp can name its Figma frame alongside the committed PNG:

```yaml
comp:
  phone:
    figma: https://www.figma.com/design/ExampleKey/Plans?node-id=1-2
    file: docs/design/comps/plans-phone.png
    version: "123456789"
  desktop: docs/design/comps/plans-desktop.png
```

`figma` and `file` are required nonempty strings. The frame URL must be an HTTPS
Figma design/file link with one `node-id`; [comp-source-invalid](../../rules/comp-source-invalid/)
checks its identity offline. `file` is a project-relative
PNG path without parent traversal or platform-specific separators. `version` is
an optional opaque string. Extra fields are rejected. Plain paths and source
objects can share one mapping; global paths and `pending` retain their meaning.

Lint, the catalog and fidelity tools use the committed file without contacting
Figma. Formatting and structured edits preserve the source metadata. Capture
leaves Figma-managed comps alone; refresh their committed PNGs from their Figma
frames with `starboard comps pull` and check their versions with `starboard comps check`. Never store an access token in the comp source.

## Penpot comp sources

A form factor can instead name a specific Penpot board and its committed PNG:

```yaml
comp:
  phone:
    penpot: https://design.penpot.app/?screen=workspace&file-id=12345678-1234-1234-1234-123456789abc&page-id=23456789-1234-1234-1234-123456789abc&board-id=34567890-1234-1234-1234-123456789abc
    file: docs/design/comps/plans-phone.png
    version: "123"
```

The `penpot` and `file` fields are required nonempty strings; the link must belong to the instance configured by `penpot.baseUrl` in
`starboard.yaml` (hosted Penpot by default) and identify the file, page and
board; either the current query-string workspace route or the older hash route is accepted. The existing `comp-source-invalid` rule checks that identity offline.
Use one provider per entry and a project-relative PNG path. The optional
version records the design file revision. Catalog, formatting, structured
edits and fidelity readers keep working with the committed PNG.

Runtime capture protects this file in the same way as a Figma comp, including
alternate registry paths or filesystem aliases. The Penpot pull and revision
transport are being implemented separately; until then, refresh the local board
PNG manually. Credentials are never stored in the project.

## Regions

Each entry of `layout`, of a `layouts` override, of a container's
`children` and a list's `item` is a region:

| Field | Value |
| --- | --- |
| `region` | The region's name: lowercase letters, digits and hyphens, starting with a letter. Required everywhere except on a list's `item`. Unique within one layout tree, `item`s included ([duplicate-region](../../rules/duplicate-region/)). |
| `kind` | Required, except on an instance. One of the [kinds below](#kinds) ([unknown-kind](../../rules/unknown-kind/)). |
| `widget` | Makes the region an instance of that widget. See [Widgets](#widgets). |
| `label` | What the content is, not its final copy. Without one, the wireframe shows the name. [label-too-long](../../rules/label-too-long/) warns past 40 characters, except on a `text` region, whose label may be its copy. |
| `to` | The ID of the screen it links to (a screen, never `screen#region`). It must be registered ([edge-unresolved](../../rules/edge-unresolved/)) and share a platform with this screen, unless this region has a `platformNote` ([edge-platform-mismatch](../../rules/edge-platform-mismatch/)). Or a page outside the app: an `https://` or `http://` URL, or a `mailto:` address. An external `to` is a link but not an edge: it is in no flow, map or screen catalog, and is not looked up among the screens. |
| `params` | With `to`: what the link opens its screen with, such as `{category: terrain}` for a catalog filtered to terrain. A mapping of parameter name (lowercase letters, digits and hyphens) to one value. Links to the same screen with different `params` are different links to [duplicate-edge](../../rules/duplicate-edge/); the app map still shows one link per screen. |
| `requires` | One name for what a person must be allowed to do to see or use the region. Checked against the `requires` vocabulary when there is one ([vocabulary-unknown](../../rules/vocabulary-unknown/)). |
| `status` | `shipped` or `proposed`. A proposed region on a shipped screen proposes a change; a shipped region on a proposed screen is an error ([status-conflict](../../rules/status-conflict/)). |
| `platformNote` | Why this region links to a screen on other platforms. |
| `in` | The screen states the region shows in, such as `[filled]`; left out, it shows in every state. Each must be one of the screen's `states` ([state-unknown](../../rules/state-unknown/)). Not allowed inside a widget, which belongs to no screen: put it on the instance. See [Screen states](#screen-states). |
| `on` | What happens when a person acts on the region besides following its `to`: a list of interactions, each a trigger and an action. See [Interactions](#interactions). |
| `transition` | The design system's `transition` token that carries following `to`, as `@token:<name>`. Left out, the link plays `design.transitions` for the presentation of the screen it leads to. See [Transitions](#transitions). |
| `story` | Optional Storybook story ID, for example `components-price-card--default`. On a widget instance this overrides the inherited story. |
| `width` | For a child of a `row`, `bar`, `footer` or `split`: pixels (`220`) or a fraction of the row (`1/3`). For a child of a `wrap` or a `carousel`, its width in the same forms. |
| `columns` | `grid` only: how many columns its children fill, row by row, from 1 to 12. Default: 2. |
| `align` | How a container's children sit across its axis: `start`, `center`, `end` or `stretch` (the default). See [Layout](#layout). |
| `justify` | How a container's children are spread along its axis: `start` (the default), `center`, `end` or `space-between`. See [Layout](#layout). |
| `padding` | Containers only: pixels inside the container, around its children. See [Layout](#layout). |
| `gap` | Containers only: pixels between the container's children. See [Layout](#layout). |
| `position` | A child of a `freeform` only: where it sits, `{x, y}` in pixels from the freeform's top left, and optionally its `width` and `height`. Anywhere else it is [position-outside-freeform](../../rules/position-outside-freeform/). |
| `style` | The design tokens that paint this region and everything inside it, by role. See [Style](#style). |
| `set` | On an instance only: the labels and links it changes, by the widget's region names. See [Widgets](#widgets). |
| `children` | Containers only (`column`, `row`, `section`, `bar`, `footer`, `card`, `grid`, `wrap`, `split`, `sidebar`, `scroll`, `carousel`, `overlay`, `tab-group`, `accordion`, `disclosure`, `popover` and `freeform`): the regions inside, a list of regions. |
| `item` | `list` only: the one region each row is drawn as. |
| `empty` | `list` only: the empty state, `{label: …}`. |
| `items` | `tabs`, `nav` and `menu` only: the entries. |

Each entry of `items` has a `label` (required), and may have `to`,
`params`, `requires`, `status`, `transition` and `on`, which mean what
they mean on a region.

Every `to`, including those in `item`, `items` and `on`, is a link in the
[app map](../../concepts/map-vs-flows/).

A `layouts` override uses the same region names as the default layout for
the same parts of the screen, so a flow's `@screen#region` reference holds
on every form factor. [edge-parity](../../rules/edge-parity/) warns when an
override drops a link the default layout has. See
[Desktop and web layouts](../../guides/desktop-and-web/).

## Screen states

A screen that looks different when it is empty, loading or read-only lists
those states under `states`, and each region that shows only in some of them
says which with `in`:

```yaml
screens:
  shop.cart:
    title: Cart
    area: shop
    presentation: root
    states: [empty, filled]
    layout:
      - {region: note, kind: text, label: Your cart is empty, in: [empty]}
      - {region: items, kind: list, in: [filled]}
      - {region: checkout, kind: primary-action, label: Check out, in: [filled]}
```

A region with no `in` shows in every state. The wireframe draws the first
state, the one the screen opens in, and its title names it: "Cart (empty) —
phone". `generate` also draws every other state, as
`<id>~<state>.<form-factor>.svg` next to `<id>.<form-factor>.svg`, and the
screen catalog shows them all. A screen whose states change no region keeps
one wireframe per form factor. `starboard render --state S` and the MCP
`starboard_render` tool's `state` draw one state.

## Interactions

A region's `to` is followed on a tap. Anything else a person can do to it,
and what follows, goes under `on`:

```yaml
- region: items
  kind: list
  in: [filled]
  item:
    kind: card
    to: product.detail
    on:
      - {trigger: swipe-left, action: reveal, target: remove}
      - {trigger: long-press, action: open, to: item.menu}
      - {trigger: "key:delete", action: set-state, state: empty}
```

| Field | Value |
| --- | --- |
| `trigger` | Required. `tap`, `long-press`, `hover`, `focus`, `swipe-left`, `swipe-right`, `swipe-up`, `swipe-down`, `drag`, `scroll-past`, `key:<name>` (such as `key:escape` or `key:cmd+k`), or `after:<delay>`: milliseconds (`after:500ms`), seconds (`after:5s`) or a duration token's name (Play waits that token's value in the linked design system, its reduced value under Reduce motion). Quote `key:` and `after:` triggers inside `{…}`. |
| `action` | `navigate`, `back`, `dismiss`, `open` (a sheet, dialog or popover screen), `toggle`, `set-state`, `reveal` or `scroll-to`. Left out on an entry with a `to`, it is `navigate`. |
| `to` | `navigate` and `open` only, and required there: the screen it leads to. It is a link like a region's `to`: it joins the app map and is checked by [edge-unresolved](../../rules/edge-unresolved/). |
| `state` | `set-state`: required, the state of this screen it sets. `navigate` and `open`: optional, the state the screen it leads to opens in. Either way, a declared state ([state-unknown](../../rules/state-unknown/)). |
| `target` | `reveal` and `scroll-to` only, and required there: the region of the same layout it acts on ([action-target-unknown](../../rules/action-target-unknown/)). |
| `transition` | The `transition` token that carries the change, as `@token:<name>`. See [Transitions](#transitions). |

An entry inside a widget may not name a `state`, as a widget belongs to no
screen; its `target` names a region of the widget.

## Transitions

How a change moves comes from the linked design system: `transition` names
one of its `transition` tokens (a duration, a delay and an easing curve,
with a reduced-motion value when the design system has a `motion` axis):

```yaml
- {region: checkout, kind: primary-action, to: checkout.pay, transition: "@token:checkout-push"}
```

A link with no `transition` plays the default for the presentation of the
screen it leads to, set under `design.transitions` in `starboard.yaml`.
Every token named must be a transition token of the contract
([transition-token-missing](../../rules/transition-token-missing/)).
Keyframe animation, such as a loader, is not modelled.

The web and desktop apps' [Play](../../guides/browser/#what-you-see) mode
animates each change with its transition: a pushed screen slides in, a
sheet rises, a dialog or window zooms in, going back reverses the way the
screen leaving came in, and a state change fades. Going back plays the
default of the presentation of the screen leaving. A state change plays only
its own `transition`, never a presentation's default.

## Layout

A container lays out its children the way a design tool's auto layout does,
and four keys change how:

```yaml
- region: toolbar
  kind: bar
  align: center
  justify: space-between
  padding: 12
  children:
    - {region: back, kind: action, label: Back}
    - {region: save, kind: primary-action, label: Save}
- region: empty
  kind: column
  align: center
  justify: center
  gap: 16
  children:
    - {region: message, kind: header, label: Nothing here yet}
    - {region: start, kind: primary-action, label: Start}
```

| Key | On | Value |
| --- | --- | --- |
| `align` | `column`, `section`, `card`, `sidebar`, `disclosure`, `popover`, `row`, `bar`, `footer`, `wrap` | Across the axis. `stretch`, the default, makes each child as wide as a stack (as tall as a row). `start`, `center` and `end` size each child to its content instead (a `header`, `text`, `action`, `primary-action`, `field`, `card`, `banner` or `menu` to its label, any other to the room, or its `width`) and place it there. |
| `justify` | the same | Along the axis. `start`, the default, packs the children at the start; `center` and `end` move them; `space-between` puts the room left between them. In a row, a child that hugs its label then does not stretch. In a stack, a child that fills (a `list`, `form`, `spacer` or stretching container) takes the room first, so `justify` changes nothing. In a `wrap`, each line is spread. |
| `padding` | every container | Pixels around the children, below the caption as well as beside and under them, in place of the wireframe's own. `0` is none. |
| `gap` | every container | Pixels between the children, in place of the wireframe's own. |

`align` or `justify` on any other kind, or `padding` or `gap` on a kind that
holds no children, is [schema-invalid](../../rules/schema-invalid/).

Fixed positions are not a layout key: only a child of a
[`freeform`](#freeform) may have a `position`, so a region placed at fixed
coordinates is always inside a container made for it.

## Style

When `starboard.yaml` links a design system, a region's `style` names the
tokens that paint it and everything inside it, in place of the project's
role tokens ([Theming wireframes](../../guides/design-systems/)):

```yaml
- region: plan
  kind: section
  style: {surface: surface-raised, border: accent}
  children:
    - {region: price, kind: text, label: Price / month, style: {text: accent}}
```

| Key | Paints |
| --- | --- |
| `surface` | The region's background and what derives from it. |
| `text` | Labels and names. |
| `border` | Outlines. |
| `accent` | Actions, primary actions and the chrome. |
| `radius` | Corner radii. |
| `font` | Label type. |

A style changes how a region is painted, never its size, so the roles that
size a wireframe (`spacing` and `text-size`) are not style keys. Any other
key is [schema-invalid](../../rules/schema-invalid/). A token the contract
does not have is [style-token-missing](../../rules/style-token-missing/),
and that role keeps the project's token. The neutral wireframe, and
`starboard generate`, ignore styles.

## Widgets

A **widget** is a region tree you use on many screens: a price card, a
search bar, a row of filters. Define it once under `widgets`, then place an
**instance** of it with `widget:`.

```yaml
screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - region: pro
        widget: price-card
        set:
          name: {label: Pro}
          choose: {to: checkout.pro}
      - {region: basic, widget: price-card}
widgets:
  price-card:
    title: Price card
    purpose: A plan's name, its price and the button to choose it.
    layout:
      - region: card
        kind: section
        style: {surface: surface-raised}
        children:
          - {region: name, kind: header, label: Plan name}
          - {region: price, kind: text, label: Price / month}
          - {region: choose, kind: primary-action, label: Choose plan}
```

| Widget field | Required | Value |
| --- | --- | --- |
| `title` | yes | The widget's name for people. |
| `purpose` | no | One sentence on what it is for. |
| `tokens` | no | The Airframe widget its style tokens were declared as. |
| `story` | no | The default Storybook story ID of this widget. When `storybook.url` is configured, the generated catalogs link to it. |
| `layout` | yes | Exactly one region, the widget's root. Wrap several in a `column`, `row` or `section`. |

A widget ID is lowercase letters, digits and hyphens, starting with a
letter ([id-invalid](../../rules/id-invalid/)).

To make a widget part of the design system, run
`airframe widget declare <widget-id>` in the design system, which mints one
semantic token per styled part, then `airframe build` and
[`starboard widget link <widget-id>`](../cli/#starboard-widget-link), which
points each pick at its token and sets `tokens`. A `tokens` the contract has
no token for is [widget-tokens-missing](../../rules/widget-tokens-missing/).

An instance is drawn as a copy of its widget's root region:

- It keeps its own `region` name, and its own `width`, `status`, `requires`
  and `platformNote` when it has them.
- Its effective `story` is the explicit instance ID, the widget root ID,
  or the widget definition ID, in that order. Clearing an instance ID
  restores inheritance. This contract stores the identifier; resolution
  and navigation are subsequent implementation layers.
- It may not have `kind`, `label`, `to`, `style`, `children`, `item`,
  `empty` or `items`: its shape is the widget's, so every use stays the same.
- `set` changes the `label`, `to` or `params` of the widget's regions, keyed
  by their names in the widget ([widget-set-unknown](../../rules/widget-set-unknown/)).
  `params` replace the region's own as a whole, and need a `to`, from the
  widget or beside them in `set`.
- Each region inside it is named `instance/inner`, such as `pro/choose`, so a
  flow can point at one part of one use: `@plans.home#pro/choose`. A list's
  `item` instance has no name, so its regions take the list's name instead,
  such as `plans/choose`, or `item/choose` when the list has none.

A widget may hold instances of other widgets, but not of itself
([widget-cycle](../../rules/widget-cycle/)). An instance of a widget that
is not defined is [widget-unknown](../../rules/widget-unknown/).

## Kinds

Each kind below shows a layout and the wireframe `starboard render` draws
from it, in a small 360 × 320 frame. In a full screen, the regions of a
layout stack top to bottom: a `bar` first in the layout pins to the top of
the frame, `tabs` last pins to the bottom with a `footer` just before it
pinned above them (or a `footer` last on its own), and `list`, `form`,
`spacer` and the stretching containers (`column`, `row`, `section`,
`split`, `sidebar` and `scroll`) share the height that is left. The other
containers are as tall as what they hold. Region names appear in small
monospace at the top right, a `requires` shows a lock and its name, and a
`proposed` region is dashed. What does not fit is clipped, with a marker.

### `column`

A container that stacks its `children` top to bottom.

```yaml
- region: details
  kind: column
  children:
    - {region: title, kind: header, label: Activity name}
    - {region: when, kind: text, label: Day and time}
    - {region: notes, kind: text, label: Notes}
```

![The column wireframe: a captioned box with a header and two text regions stacked inside](../kinds/column.svg)

### `row`

A container that sets its `children` side by side. A child's `width` is
pixels or a fraction of the row; children without one share the rest
equally.

```yaml
- region: shell
  kind: row
  children:
    - {region: when, kind: text, label: Day and time, width: 1/3}
    - {region: where, kind: map, label: Place}
```

![The row wireframe: a text region a third wide beside a map](../kinds/row.svg)

### `section`

A container that groups related regions under one name, stacked like a
`column`.

```yaml
- region: credentials
  kind: section
  children:
    - {region: email, kind: field, label: Email address}
    - {region: password, kind: field, label: Password}
```

![The section wireframe: a captioned box holding two fields](../kinds/section.svg)

### `bar`

A container for a toolbar or app bar: its `children` sit side by side. A
`bar` first in a layout pins to the top of the frame.

```yaml
- region: app-bar
  kind: bar
  children:
    - {region: title, kind: header, label: Trip name · dates}
    - {region: info, kind: action, label: Info, requires: viewTrip}
```

![The bar wireframe: a bar at the top holding a header and an action with a lock marked viewTrip](../kinds/bar.svg)

### `grid`

A grid of cells, in rows and columns. It fills `columns` equal columns
with its `children`, row by row, like a photo grid or a dashboard of cards.
Each row is as tall as its tallest child. `columns` is 2 when it is not
set.

```yaml
- region: albums
  kind: grid
  columns: 3
  children:
    - {region: first, kind: card, label: Album}
    - {region: second, kind: card, label: Album}
    - {region: third, kind: card, label: Album}
    - {region: fourth, kind: card, label: Album}
    - {region: fifth, kind: card, label: Album}
```

![The grid wireframe: five cards in rows of three](../kinds/grid.svg)

### `wrap`

Children side by side, wrapping onto new lines. Its `children` sit side
by side, and a new line starts when the next one does not fit, like a set
of tags or filter chips. A child is as wide as its label needs, or its own
`width`.

```yaml
- region: tags
  kind: wrap
  children:
    - {region: food, kind: action, label: Food}
    - {region: museums, kind: action, label: Museums}
    - {region: nightlife, kind: action, label: Nightlife}
    - {region: outdoors, kind: action, label: Outdoors}
    - {region: shopping, kind: action, label: Shopping}
```

![The wrap wireframe: five chips that run onto three lines](../kinds/wrap.svg)

### `split`

Two or more panes side by side, divided. It is a split view, with a
divider between each pane, such as a mail client's list and message. A
pane's `width` is pixels or a fraction, as in a `row`.

```yaml
- region: mail
  kind: split
  children:
    - region: inbox
      kind: list
      width: 2/5
      item: {kind: card, label: Sender · subject}
    - {region: message, kind: text, label: The message read}
```

![The split wireframe: a list two fifths wide, a divider with a grip, and the message pane](../kinds/split.svg)

### `sidebar`

A side pane beside the main content. It holds any regions, stacked top
to bottom: a search field, a `nav`, a button at the foot. Beside other
regions in a `row` or `split`, it takes a third of the width, at most
240 px, unless it has a `width`.

```yaml
- region: shell
  kind: row
  children:
    - region: side
      kind: sidebar
      children:
        - {region: search, kind: field, label: Search}
        - region: places
          kind: nav
          items:
            - {label: Notes}
            - {label: Trash}
    - {region: note, kind: text, label: The note open}
```

![The sidebar wireframe: a narrow panel holding a search field and a nav, beside the note](../kinds/sidebar.svg)

### `scroll`

A region that scrolls its children. Its `children` stack at their
natural heights, and what does not fit is hidden below the edge, with a
scroll bar. Unlike the frame's own clipping, this draws no overflow marker.

```yaml
- region: terms
  kind: scroll
  children:
    - {region: intro, kind: header, label: Terms of service}
    - {region: body, kind: media, label: Long legal text}
    - {region: more, kind: media, label: More legal text}
    - {region: agree, kind: primary-action, label: I agree}
```

![The scroll wireframe: a header and a long text block, the rest hidden, with a scroll bar on the right](../kinds/scroll.svg)

### `carousel`

Children one after another, scrolled sideways. Its `children` are slides
side by side, each four fifths of the width so the next one peeks in, or
its own `width`, with a page dot per slide below.

```yaml
- region: featured
  kind: carousel
  children:
    - {region: first, kind: card, label: Featured trip}
    - {region: second, kind: card, label: Featured trip}
    - {region: third, kind: card, label: Featured trip}
```

![The carousel wireframe: one slide with the next one peeking in, and three page dots](../kinds/carousel.svg)

### `overlay`

Children layered on top of one another. It is a z-stack: its first child
fills it, and the rest are layered over that one at its foot, such as a
caption over a photo.

```yaml
- region: hero
  kind: overlay
  children:
    - {region: photo, kind: media, label: Cover photo}
    - {region: caption, kind: header, label: Trip name over the photo}
```

![The overlay wireframe: a photo with a header drawn over its lower edge](../kinds/overlay.svg)

### `freeform`

Children placed at positions of their own. It is a container for fixed
positioning: each child with a `position` sits where it says, `x` and `y`
pixels from the freeform's top left (inside its caption), as wide as its
`width` or its content, and as tall as its `height` or its content.
Children are drawn in the order written, so a later one is drawn over an
earlier one, and what runs past the freeform's edge is hidden. A child
without a `position` is stacked at the top. A `position` anywhere but on a
freeform's child is
[position-outside-freeform](../../rules/position-outside-freeform/).

```yaml
- region: route
  kind: freeform
  children:
    - region: map
      kind: media
      label: Route map
      position:
        x: 0
        y: 0
        width: 330
        height: 200
    - {region: start, kind: action, label: Start, position: {x: 24, y: 140}}
    - {region: stop, kind: action, label: Stop, position: {x: 230, y: 40}}
```

![The freeform wireframe: a route map with a Start action placed near its bottom left and a Stop action near its top right](../kinds/freeform.svg)

### `footer`

The bottom of a screen or section. It is a bottom bar, such as a checkout
bar or a bottom toolbar: its `children` sit side by side, as in a `bar`. A
`footer` last in a layout, or just before a trailing `tabs`, pins to the
bottom of the frame.

```yaml
- {region: summary, kind: text, label: 3 items · $42.00}
- region: checkout-bar
  kind: footer
  children:
    - {region: total, kind: text, label: Total $42.00}
    - {region: pay, kind: primary-action, label: Pay now, to: checkout.pay}
```

![The footer wireframe: a text region at the top and a bar pinned to the bottom holding a total and a Pay now primary action](../kinds/footer.svg)

### `spacer`

Empty space between regions. It takes the height left, pushing what
follows to the bottom; in a `row`, the width left. It draws only its name.

```yaml
- {region: welcome, kind: header, label: Welcome}
- {region: gap, kind: spacer}
- {region: start, kind: primary-action, label: Get started}
```

![The spacer wireframe: a header at the top, empty space, and a primary action at the bottom](../kinds/spacer.svg)

### `divider`

A line between regions. It is a rule across a stack, or upright and thin
between regions side by side in a `row`.

```yaml
- {region: account, kind: action, label: Account}
- {region: rule, kind: divider}
- {region: sign-out, kind: action, label: Sign out}
```

![The divider wireframe: two actions with a line between them](../kinds/divider.svg)

### `tabs`

A tab bar: its `items` side by side. `tabs` last in a layout pins to the
bottom of the frame.

```yaml
- {region: title, kind: header, label: Checklist}
- region: tabs
  kind: tabs
  items:
    - {label: Timeline}
    - {label: Checklist}
    - {label: Inbox}
    - {label: Map}
```

![The tabs wireframe: a header at the top and four tabs pinned to the bottom](../kinds/tabs.svg)

### `nav`

A sidebar: its `items` stacked top to bottom. On a wide layout it is
usually the first child of a `row`.

```yaml
- region: notebooks
  kind: nav
  items:
    - {label: All notes}
    - {label: Pinned}
    - {label: Trash}
```

![The nav wireframe: three navigation items stacked in a captioned box](../kinds/nav.svg)

### `menu`

A menu, or a set of choices such as a picker: its `items` in a row.

```yaml
- region: category
  kind: menu
  items:
    - {label: Food}
    - {label: Sight}
    - {label: Travel}
```

![The menu wireframe: three menu entries in a row](../kinds/menu.svg)

### `tab-group`

Tabs with the content of the chosen one. Each child is a panel, and its
`label` (or name) is its tab. The first panel is drawn open below the tabs;
the others are drawn as their tabs. Use `tabs` for a tab bar that leads to
other screens.

```yaml
- region: details
  kind: tab-group
  children:
    - region: overview
      kind: column
      label: Overview
      children:
        - {region: summary, kind: text, label: Dates · places}
        - {region: map, kind: media, label: Route map}
    - {region: people, kind: list, label: People}
    - {region: costs, kind: list, label: Costs}
```

![The tab-group wireframe: three tabs, Overview selected, and the Overview panel below them](../kinds/tab-group.svg)

### `accordion`

Sections that open and close, one or more at a time. It is a stack of
collapsible sections: the first child is drawn open, the others closed, as
one strip each with its label.

```yaml
- region: faq
  kind: accordion
  children:
    - region: billing
      kind: section
      label: Billing
      children:
        - {region: answer, kind: text, label: How billing works}
    - {region: refunds, kind: section, label: Refunds}
    - {region: privacy, kind: section, label: Privacy}
```

![The accordion wireframe: the Billing section open, then Refunds and Privacy closed](../kinds/accordion.svg)

### `disclosure`

One section that opens and closes. It is one expandable group, drawn
open: a caption with a disclosure mark, its `children` stacked below, as in
a `section`.

```yaml
- region: advanced
  kind: disclosure
  label: Advanced options
  children:
    - {region: proxy, kind: field, label: Proxy server}
    - {region: port, kind: field, label: Port}
```

![The disclosure wireframe: an open Advanced options group holding two fields](../kinds/disclosure.svg)

### `header`

A heading or title.

```yaml
- {region: title, kind: header, label: Trip name · dates}
```

![The header wireframe: one box with its label](../kinds/header.svg)

### `text`

A line or paragraph of text. Its label may be the copy itself, such as a
tagline: [label-too-long](../../rules/label-too-long/) does not apply.

```yaml
- {region: summary, kind: text, label: Dates · places · nights}
```

![The text wireframe: one short box with its label](../kinds/text.svg)

### `list`

A list of rows. Its `item` is drawn three times; its `empty` label is the
list's empty state.

```yaml
- region: days
  kind: list
  item: {kind: card, label: Time · activity · who is going}
  empty:
    label: No activities yet
```

![The list wireframe: three cards stacked in a captioned box](../kinds/list.svg)

### `card`

One card: a self-contained summary, often a list's `item`. A card may hold
`children`, stacked as in a `section`, when its parts need names of their
own; it is then as tall as they need.

```yaml
- {region: next-trip, kind: card, label: Trip · dates · people}
```

![The card wireframe: one box with its label](../kinds/card.svg)

### `media`

An image or video, drawn as a crossed box.

```yaml
- {region: hero, kind: media, label: Illustration of a map and a suitcase}
```

![The media wireframe: a box crossed corner to corner](../kinds/media.svg)

### `map`

A map, drawn as a crossed box taller than `media`.

```yaml
- {region: map, kind: map, label: Activities on the map}
```

![The map wireframe: a tall box crossed corner to corner](../kinds/map.svg)

### `banner`

A message across the screen, such as a warning or a notice.

```yaml
- {region: offline, kind: banner, label: Offline · changes sync later}
```

![The banner wireframe: one wide box with its label](../kinds/banner.svg)

### `popover`

Content shown over the screen, near what opened it. It is a floating
panel, such as a filter menu or a tooltip with controls: its `children`
stacked in a raised box with a pointer, no wider than 280 px. A screen that
is itself a modal, a sheet or a dialog is a `presentation`, not a region.

```yaml
- {region: filter, kind: action, label: Filter}
- region: filters
  kind: popover
  children:
    - {region: when, kind: field, label: Date range}
    - {region: apply, kind: primary-action, label: Apply}
```

![The popover wireframe: a Filter action with a floating panel below it holding a field and an Apply button](../kinds/popover.svg)

### `form`

A form, drawn as one box, when its fields need no names of their own. Use a
`section` of `field`s when they do.

```yaml
- {region: details, kind: form, label: Name · email · password}
```

![The form wireframe: one box with its label](../kinds/form.svg)

### `field`

One input: a text field, a picker or a toggle.

```yaml
- {region: email, kind: field, label: Email address}
```

![The field wireframe: one box with its label](../kinds/field.svg)

### `action`

A button or link.

```yaml
- {region: packing, kind: action, label: Packing list, status: proposed}
```

![The action wireframe: one box with a dashed outline, since it is proposed](../kinds/action.svg)

### `primary-action`

The screen's main action, drawn darker than an `action`.

```yaml
- {region: add-activity, kind: primary-action, label: Add activity, requires: editLogistics}
```

![The primary-action wireframe: a darker box with a lock marked editLogistics](../kinds/primary-action.svg)
