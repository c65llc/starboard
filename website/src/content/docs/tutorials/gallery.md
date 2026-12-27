---
title: Browse a project in the gallery
description: See every screen and flow of a project at a glance, theme the wireframes with your design system's modes, filter by ID or status, and jump into a screen.
sidebar:
  order: 1
art:
  image: /tutorials/gallery/gallery.webp
  tools: [starboard]
  alt: The gallery of Greenhouse, its two flows above its three screens.
---

**[Open Greenhouse in Starboard](https://starboard.uijig.com/app/?demo=greenhouse#/gallery)** · Edits stay in this tab. [Download the project](https://uijig.com/greenhouse-example.tar.gz) for local work.

The gallery is the first view a project opens in. It shows each flow as a card you can walk through and each screen as a wireframe drawn from `docs/flows/screens.yaml`.

## Open the gallery

Open Greenhouse and choose **Gallery** in the toolbar. Screens are grouped by area; each card shows the screen's title, its ID and its status and presentation.

<figure class="shot">
  <a href="/tutorials/gallery/gallery.webp"><img src="/tutorials/gallery/gallery.webp" width="1400" height="880" alt="The Starboard gallery for Greenhouse with the Add a plant and Water a plant flows and three screen cards." loading="lazy" decoding="async"></a>
  <figcaption>Flows first, then screens by area. The wireframes use Greenhouse's own colours and type.</figcaption>
</figure>

## Theme the wireframes

When a project has an Airframe design system (`airframe.yaml` beside `starboard.yaml`), the wireframes are drawn with its tokens. The **Wireframe theme** controls in the sidebar pick its mode axes: set **appearance** to **dark** and **density** to **compact**. Tick **Neutral** to draw plain grey wireframes instead.

<figure class="shot">
  <a href="/tutorials/gallery/dark.webp"><img src="/tutorials/gallery/dark.webp" width="1400" height="880" alt="The same gallery with the wireframes in dark appearance and compact density." loading="lazy" decoding="async"></a>
  <figcaption>Every mode axis the design system declares gets a control here.</figcaption>
</figure>

## Filter and open a screen

Type in **Filter screens** to narrow the cards by ID, such as `plants.d`, or by status with `status:proposed`.

<figure class="shot">
  <a href="/tutorials/gallery/filter.webp"><img src="/tutorials/gallery/filter.webp" width="1400" height="880" alt="The gallery filtered to plants.d, leaving the Plant screen." loading="lazy" decoding="async"></a>
  <figcaption>The filter matches IDs, areas and status.</figcaption>
</figure>

Select a card to open the screen in the editor.

<figure class="shot">
  <a href="/tutorials/gallery/open.webp"><img src="/tutorials/gallery/open.webp" width="1400" height="880" alt="The Plant screen open in the screen editor after choosing its card." loading="lazy" decoding="async"></a>
  <figcaption>The screen editor: the library on the left, the canvas in the middle, the Inspector on the right.</figcaption>
</figure>

## From the command line

`starboard generate` writes the same pictures into `docs/flows/generated/`: one wireframe per screen and form factor, the screen catalog and the app map. `starboard render` prints one wireframe, themed or not:

```sh
starboard generate
starboard render --theme --mode appearance=dark --form-factor web-narrow plants.detail > plant-dark.svg
```
