---
title: Read the app map
description: See every screen and every link between them, focus on one screen's links in and out, and read the same graph as a table.
sidebar:
  order: 6
art:
  image: /tutorials/app-map/focus.webp
  tools: [starboard]
  alt: The app map focused on plants.detail, its links in and out listed beside the graph.
---

**[Open Greenhouse in Starboard](https://starboard.uijig.com/app/?demo=greenhouse#/map)** · Edits stay in this tab. [Download the project](https://uijig.com/greenhouse-example.tar.gz) for local work.

The app map draws every screen as a box and every link between two screens as one line, with an arrowhead at each end a link leads to. The label is the region that navigates, or how many links the line stands for. It is the same graph as `docs/flows/generated/app-map.md`.

## Open the map

Choose **App map**. It opens with every screen in view, in rows when the app has too many for one line; the arrow keys, **Find a screen** or a drag reach the rest of a very large one. Use **+**, **−**, **Fit** and **100%** to zoom, drag the background to pan, type in **Find a screen** to jump to one, and pick a **Platform** in the sidebar to see one platform's screens.

<figure class="shot">
  <a href="/tutorials/app-map/map.webp"><img src="/tutorials/app-map/map.webp" width="1400" height="880" alt="The Greenhouse app map: plants.add, plants.detail and plants.list in the plants area, with their links." loading="lazy" decoding="async"></a>
  <figcaption>Dashed boxes and links are proposed; red ones have lint errors.</figcaption>
</figure>

## Focus on a screen

Select a screen, or press Tab to move between them. **Focus**, in the sidebar, keeps the screens one or two steps away and hides the rest; the panel lists the links in and out, the flows that pass through, and a link to open the screen in the editor.

<figure class="shot">
  <a href="/tutorials/app-map/focus.webp"><img src="/tutorials/app-map/focus.webp" width="1400" height="880" alt="plants.detail selected: one link out, two links in, and the flows that pass through it." loading="lazy" decoding="async"></a>
  <figcaption>Space centres the selected screen, Enter opens it and Escape clears the selection.</figcaption>
</figure>

## Read it as a table

Choose **Every link as a table** for one row per link: from, region, to, kind and status.

<figure class="shot">
  <a href="/tutorials/app-map/table.webp"><img src="/tutorials/app-map/table.webp" width="1400" height="880" alt="The app map's table of links under the graph." loading="lazy" decoding="async"></a>
  <figcaption>The table is what screen readers and reviews use; it lists exactly what the arrows show.</figcaption>
</figure>

## From the command line

```sh
starboard generate   # writes docs/flows/generated/app-map.md (GitHub draws it)
starboard lint       # unreachable screens, links to missing screens, edge parity
```
