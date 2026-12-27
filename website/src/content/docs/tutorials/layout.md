---
title: Arrange regions with layout containers
description: Use the layout tree and the Inspector to turn a section into a grid, set padding and gap, align a bar's children and find containers in the library.
sidebar:
  order: 3
art:
  image: /tutorials/layout/grid.webp
  tools: [starboard]
  alt: The plants section turned into a two-column grid of plant cards.
---

**[Open Greenhouse in Starboard](https://starboard.uijig.com/app/?demo=greenhouse#/screens/plants.list)** · Edits stay in this tab. [Download the project](https://uijig.com/greenhouse-example.tar.gz) for local work.

Every screen is a tree of regions. Containers (column, row, section, bar, grid, wrap, split, sidebar, scroll, carousel, overlay, freeform, footer) hold other regions and decide how they sit. The [layout guide](/guides/layout/) lists every container and option; this tutorial uses four of them.

## Select a container

Open **Screens**, then **plants.list**. The Inspector's **Layout** tree lists the screen's regions; select **plants**, a section holding two cards.

<figure class="shot">
  <a href="/tutorials/layout/tree.webp"><img src="/tutorials/layout/tree.webp" width="1400" height="880" alt="plants.list with the plants section selected in the layout tree and its options in the Inspector." loading="lazy" decoding="async"></a>
  <figcaption>Selecting a region in the tree or on the canvas shows its options below the screen's.</figcaption>
</figure>

## Make it a grid

Set **Kind** to **grid**. A grid fills **Columns** (2 by default) row by row. Set **Gap** to 12 and **Padding** to 8: pixels between the children and around them.

<figure class="shot">
  <a href="/tutorials/layout/grid.webp"><img src="/tutorials/layout/grid.webp" width="1400" height="880" alt="The plants section as a two-column grid with a 12 pixel gap and 8 pixel padding." loading="lazy" decoding="async"></a>
  <figcaption>The canvas redraws as you type. Leave a field empty for the wireframe's default.</figcaption>
</figure>

## Align a bar's children

Select **app-bar**. Set **Align** to **center** (across the bar) and **Justify** to **space-between** (along it), so the title and the action sit at either end.

<figure class="shot">
  <a href="/tutorials/layout/align.webp"><img src="/tutorials/layout/align.webp" width="1400" height="880" alt="The app bar selected with Align center and Justify space-between." loading="lazy" decoding="async"></a>
  <figcaption>Align and justify apply to stacks, rows, bars, footers and wraps.</figcaption>
</figure>

## Find a container in the library

Type in the library's **Search** to find a region kind by name or description, then drag it in or press **Enter** to add it after the selection.

<figure class="shot">
  <a href="/tutorials/layout/library.webp"><img src="/tutorials/layout/library.webp" width="1400" height="880" alt="The library filtered to car, showing carousel and card." loading="lazy" decoding="async"></a>
  <figcaption>Each entry says what the region is for.</figcaption>
</figure>

## From the command line

The grid and the bar in `docs/flows/screens.yaml`:

```yaml title="docs/flows/screens.yaml"
- region: app-bar
  kind: bar
  align: center
  justify: space-between
  children: [...]
- region: plants
  kind: grid
  columns: 2
  gap: 12
  padding: 8
  children: [...]
```

```sh
starboard lint
starboard render --form-factor web-narrow plants.list > plants.svg
```
