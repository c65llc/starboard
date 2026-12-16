---
title: Add a screen and lay it out
description: Create a screen in the app, lay it out from the region library, link it from another screen and check the YAML the app writes.
sidebar:
  order: 2
art:
  image: /tutorials/screens/regions.webp
  tools: [starboard]
  alt: A new screen laid out from the library, a header, a text line, a list and a primary action.
---

Greenhouse's plant screen ends in a watering history list that grows with every watering. Give it a screen of its own.

## Create the screen

Choose **Screens**, open the screen picker (⌘P) and pick **plants.detail**.

<figure class="shot">
  <a href="/tutorials/screens/start.webp"><img src="/tutorials/screens/start.webp" width="1400" height="880" alt="The plant detail screen, whose watering history list fills the rest of the screen." loading="lazy" decoding="async"></a>
  <figcaption>The plant screen and its history list.</figcaption>
</figure>

Open the screen picker again and choose **New screen…**. Give it the ID `plants.history` and the title **Watering history**, and keep the **plants** area. The ID is the area, a dot, then the screen.

<figure class="shot">
  <a href="/tutorials/screens/new-screen.webp"><img src="/tutorials/screens/new-screen.webp" width="1400" height="880" alt="The New screen dialog with the ID plants.history and the title Watering history." loading="lazy" decoding="async"></a>
  <figcaption>The push presentation means the screen opens on top of the one before it.</figcaption>
</figure>

Select **Add screen** and fill in **Purpose** in the Inspector: one sentence that says what the screen is for.

<figure class="shot">
  <a href="/tutorials/screens/empty-screen.webp"><img src="/tutorials/screens/empty-screen.webp" width="1400" height="880" alt="The new, empty plants.history screen, with the problems count in the toolbar." loading="lazy" decoding="async"></a>
  <figcaption>An empty layout. The count in the toolbar is what lint has found so far.</figcaption>
</figure>

## Lay it out from the library

The left sidebar is the library: every region kind, grouped as Layout, Navigation, Content and Controls, and your project's widgets. Drag one onto the canvas, or select it and press **Enter** to add it after the selection. Add a **header**, a **text** line, a **list** and a **primary-action**, and name each in the Inspector.

<figure class="shot">
  <a href="/tutorials/screens/regions.webp"><img src="/tutorials/screens/regions.webp" width="1400" height="880" alt="The screen laid out from the library, with the primary action selected in the Inspector." loading="lazy" decoding="async"></a>
  <figcaption>Region names are what flows, rulings and code refer to.</figcaption>
</figure>

With **water-now** selected, set **Navigates to** to `plants.detail`.

## Link it and check

Go back to **plants.detail**, select its **history** list and set **Navigates to** to `plants.history`, so the new screen is reachable.

<figure class="shot">
  <a href="/tutorials/screens/link.webp"><img src="/tutorials/screens/link.webp" width="1400" height="880" alt="The history list on the plant screen selected and set to navigate to plants.history." loading="lazy" decoding="async"></a>
  <figcaption>The Inspector edits whichever region is selected.</figcaption>
</figure>

The **App map** now shows the new screen and both links.

<figure class="shot">
  <a href="/tutorials/screens/map.webp"><img src="/tutorials/screens/map.webp" width="1400" height="880" alt="The app map with the Watering history screen linked from the plant screen." loading="lazy" decoding="async"></a>
  <figcaption>plants.detail links to plants.history, and water-now links back.</figcaption>
</figure>

Open **plants.history** and choose the **Source** tab to see the YAML the app wrote, with lint's findings under it.

<figure class="shot">
  <a href="/tutorials/screens/source.webp"><img src="/tutorials/screens/source.webp" width="1400" height="880" alt="The Source tab showing the YAML for plants.history and the lint findings under it." loading="lazy" decoding="async"></a>
  <figcaption>Read-only while it parses; the findings link to their rule pages.</figcaption>
</figure>

Select **Fix automatically** to regenerate the stale files.

<figure class="shot">
  <a href="/tutorials/screens/fixed.webp"><img src="/tutorials/screens/fixed.webp" width="1400" height="880" alt="The finished Watering history screen with one warning left." loading="lazy" decoding="async"></a>
  <figcaption>The warning left asks for the file that implements the screen, under More screen properties.</figcaption>
</figure>

## From the command line

The same screen, written by hand in `docs/flows/screens.yaml`:

```yaml title="docs/flows/screens.yaml"
plants.history:
  title: Watering history
  area: plants
  purpose: Every time this plant was watered, newest first.
  presentation: push
  layout:
    - {region: title, kind: header}
    - {region: last-watered, kind: text, label: Last watered 2 days ago}
    - {region: waterings, kind: list, label: 'Every watering, newest first'}
    - {region: water-now, kind: primary-action, label: Water now, to: plants.detail}
```

```sh
starboard fmt
starboard generate
starboard lint
```
