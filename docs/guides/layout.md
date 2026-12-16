---
title: Lay out a screen
description: Pick the container for each part of a screen, line its children up with align, justify, padding and gap, and place regions at fixed positions inside a freeform.
art:
  image: /tutorials/layout/grid.webp
  tools: [starboard]
  alt: "A section turned into a two-column grid of cards, its gap and padding set in the Inspector."
---

A screen's layout is a tree of regions. The leaves are the things a person
sees and uses: headers, text, lists, fields, actions. The containers around
them say how those things are arranged. Starboard has the containers a
design tool has, so a wireframe can say "a grid of three", "a sidebar beside
the content" or "a label pinned over the photo" instead of approximating it
with rows and columns.

This guide builds two screens of a photo app, one container at a time. The
[`screens.yaml` reference](../../reference/screens-yaml/#kinds) has a
wireframe of every kind.

## Choose a container

Start from what the part of the screen does, not how it looks:

| You want | Use |
| --- | --- |
| Things stacked top to bottom | `column`, or `section` for a titled group |
| Things side by side | `row`, or `bar` for a toolbar or app bar |
| The bottom of a screen that stays put | `footer` (it sits above a tab bar) |
| Cells in rows and columns, such as photos or a dashboard | `grid`, with `columns` |
| Chips or tags that run onto new lines | `wrap` |
| Panes with a divider between them, such as a mail client | `split` |
| A side pane beside the main content | `sidebar` |
| Content that scrolls on its own, or pages you swipe | `scroll`, `carousel` |
| Something drawn on top of other content | `overlay`, `popover` |
| Panels behind tabs, or sections that open and close | `tab-group`, `accordion`, `disclosure` |
| A card that holds other regions | `card` |
| Room or a line between regions | `spacer`, `divider` |
| Regions at fixed coordinates | `freeform` |

## The library screen

Start a project with one web platform:

<!-- verified: empty -->
```bash
starboard init --platform web
```

Replace `docs/flows/screens.yaml` with a photo library: a toolbar, then a
split view with a sidebar of albums beside a column of tag chips and a grid
of photos. Delete `docs/flows/flows/example.md`, which names the screen
this replaces.

<!-- verified-remove: empty docs/flows/flows/example.md -->

<!-- verified-file: empty docs/flows/screens.yaml -->
```yaml
screens:
  home.main:
    title: Photos
    area: home
    purpose: Every photo in the library, filtered by album and tag.
    presentation: root
    status: proposed
    layout:
      - region: toolbar
        kind: bar
        align: center
        justify: space-between
        padding: 12
        children:
          - {region: title, kind: header, label: Photos}
          - {region: import, kind: primary-action, label: Import}
      - region: body
        kind: split
        children:
          - region: albums
            kind: sidebar
            width: 1/4
            children:
              - region: album-list
                kind: list
                item: {kind: text, label: Album · count}
          - region: browse
            kind: column
            padding: 16
            gap: 16
            children:
              - region: tags
                kind: wrap
                children:
                  - {region: people, kind: action, label: People}
                  - {region: places, kind: action, label: Places}
                  - {region: favourites, kind: action, label: Favourites}
                  - {region: videos, kind: action, label: Videos}
              - region: photos
                kind: grid
                columns: 3
                children:
                  - {region: first, kind: card, label: Photo, to: home.photo}
                  - {region: second, kind: card, label: Photo}
                  - {region: third, kind: card, label: Photo}
                  - {region: fourth, kind: card, label: Photo}
                  - {region: fifth, kind: card, label: Photo}
  home.photo:
    title: Photo
    area: home
    purpose: One photo, large, with the people tagged in it.
    presentation: push
    status: proposed
    layout:
      - region: app-bar
        kind: bar
        align: center
        children:
          - {region: back, kind: action, label: Back, to: home.main}
          - {region: name, kind: header, label: Photo name · date}
      - region: picture
        kind: freeform
        children:
          - region: image
            kind: media
            label: The photo
            position:
              x: 0
              y: 0
              width: 360
              height: 240
          - {region: tag, kind: action, label: Name, position: {x: 140, y: 90}}
      - region: details
        kind: accordion
        children:
          - {region: info, kind: section, label: Camera · lens · place}
          - {region: people-list, kind: section, label: People in this photo}
```

What each container does here:

- The **`bar`** sets the title and Import side by side. `align: center`
  centres them across the bar, `justify: space-between` pushes them to its
  two ends, and `padding: 12` keeps 12 pixels around them.
- The **`split`** divides the window into panes with a divider between
  them. Its first pane is a **`sidebar`** a quarter of the width
  (`width` takes pixels or a fraction, as in a `row`).
- The **`column`** stacks the tags above the photos, 16 pixels apart
  (`gap`) and 16 pixels in from its edges (`padding`).
- The **`wrap`** lays the tag chips side by side, each as wide as its label,
  and starts a new line when the next one does not fit.
- The **`grid`** fills three equal columns with its cards, row by row.

## Line children up

Four keys on a container work like a design tool's auto layout:

- `align` places the children across the container's axis: `stretch` (the
  default), `start`, `center` or `end`.
- `justify` places them along it: `start` (the default), `center`, `end` or
  `space-between`.
- `padding` is the room, in pixels, between the container's edge and its
  children.
- `gap` is the room, in pixels, between one child and the next.

`padding` and `gap` work on every container; `align` and `justify` on the
stacks and rows (`column`, `section`, `card`, `sidebar`, `disclosure`,
`popover`, `row`, `bar`, `footer`, `wrap`). The
[Layout reference](../../reference/screens-yaml/#layout) says exactly how
each value sizes a child.

## Place regions at fixed positions

Most of a screen should flow: a region's place follows from its container,
so the layout holds at every form factor. When something really sits at
coordinates, such as a label pinned on a photo or a marker on a map, put it
in a **`freeform`**. In the photo screen above, the photo fills the
freeform from its top left, and the Name tag sits 140 pixels in and 90
down, drawn over the photo because it comes later in the list.

`position` is allowed only on a freeform's child. Anywhere else it is
[position-outside-freeform](../../rules/position-outside-freeform/), an
error, so a fixed position is always inside a container made for it and a
reviewer can find every one.

The **`accordion`** under the photo holds sections that open and close; the
wireframe draws the first one open.

## Check and draw it

<!-- verified: empty -->
```bash
starboard fmt
starboard generate
starboard lint
starboard render home.main --form-factor web-wide -o photos.svg
```

`lint` warns that no flow names the two screens yet
([orphan-screen](../../rules/orphan-screen/)); write a flow for them as in
[Start a project](../../getting-started/first-project/). `render` draws
the library screen at `web-wide`, so you can check the layout before you
regenerate everything.

## In the app

The web and desktop apps edit the same tree:

- The **library** in the sidebar lists every kind under Layout,
  Navigation, Content and Controls, beside your project's widgets. Search
  it with Cmd+F or Ctrl+F, then drag an item onto the canvas, or press
  Enter to add it after the selected region. See
  [Editing on the canvas](../browser/#editing-on-the-canvas).
- Select a container and the **Inspector** shows its **Align**,
  **Justify**, **Padding** and **Gap**, and a grid's **Columns**.
- Give a freeform's child a `position` in the YAML or the **Source** tab;
  from then on the Inspector shows its X, Y, Width and Height.
- Or ask the [agent](../agent-panel/): "put the tags in a wrap above the
  grid" is a change it can propose with Starboard's own tools.


<figure class="shot">
  <a href="/tutorials/layout/grid.webp"><img src="/tutorials/layout/grid.webp" width="1400" height="880" alt="A section selected and turned into a two-column grid, with Columns, Padding and Gap in the Inspector." loading="lazy" decoding="async"></a>
  <figcaption>Step by step: <a href="/tutorials/layout/">Arrange regions with layout containers</a>.</figcaption>
</figure>
