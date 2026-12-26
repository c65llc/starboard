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

**[Open Greenhouse in Starboard](https://starboard.uijig.com/app/?demo=greenhouse#/screens/plants.detail)** · Edits stay in this tab. [Download the project](https://uijig.com/greenhouse-example.tar.gz) for local work.

Greenhouse's plant screen ends in a watering history list that grows with every watering. Give it a screen of its own.

## Create the screen

Choose **Screens**, open the screen picker (⌘P) and pick **plants.detail**. The foot of the Inspector lists what else mentions the screen: the files that implement it, the flows that use it and, when the project uses Gantry, the rulings that cite it.

<figure class="shot">
  <a href="/tutorials/screens/start.webp"><img src="/tutorials/screens/start.webp" width="1400" height="880" alt="The plant detail screen, whose watering history list fills the rest of the screen." loading="lazy" decoding="async"></a>
  <figcaption>The plant screen and its history list.</figcaption>
</figure>

Open the screen picker again and choose **New screen…**. Give it the title **Watering history** and keep the **plants** area. The ID follows both, `plants.watering-history`; shorten it to `plants.history`.

<figure class="shot">
  <a href="/tutorials/screens/new-screen.webp"><img src="/tutorials/screens/new-screen.webp" width="1400" height="880" alt="The New screen dialog with the title Watering history and the ID plants.history." loading="lazy" decoding="async"></a>
  <figcaption>The push presentation means the screen opens on top of the one before it.</figcaption>
</figure>

Select **Add screen** and fill in **Purpose** in the Inspector: one sentence that says what the screen is for. The screen starts as `proposed`; **Where it appears** holds its status, so change it there when the screen ships.

<figure class="shot">
  <a href="/tutorials/screens/empty-screen.webp"><img src="/tutorials/screens/empty-screen.webp" width="1400" height="880" alt="The new, empty plants.history screen, with the problems count in the toolbar." loading="lazy" decoding="async"></a>
  <figcaption>An empty layout. The count in the toolbar is what lint has found so far.</figcaption>
</figure>

## Lay it out from the library

The left sidebar is the library (under **Insert** in the desktop app): every region kind, grouped as Layout, Navigation, Content and Controls, and your project's widgets. Drag one onto the canvas, or select it and press **Enter** to add it after the selection. Add a **header**, a **text** line, a **list** and a **primary-action**, and name each in the Inspector. A name can be used once in a layout; renaming a region later changes the flows that name it too.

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

The **App map** now shows the new screen and both links, dashed while the screen is proposed.

<figure class="shot">
  <a href="/tutorials/screens/map.webp"><img src="/tutorials/screens/map.webp" width="1400" height="880" alt="The app map with the Watering history screen linked from the plant screen." loading="lazy" decoding="async"></a>
  <figcaption>plants.detail links to plants.history, and water-now links back.</figcaption>
</figure>

Open **plants.history** and choose the **Source** tab (**Source YAML** in the desktop app). It opens at the screen's own YAML, with any problems under it.

<figure class="shot">
  <a href="/tutorials/screens/source.webp"><img src="/tutorials/screens/source.webp" width="1400" height="880" alt="The Source tab showing the YAML for plants.history and one problem under it: no flow references it." loading="lazy" decoding="async"></a>
  <figcaption>Read-only while it parses. Select a problem to go to what it is about; Docs opens its rule.</figcaption>
</figure>

The app regenerates the wireframes and the app map as it saves (in the desktop app, when you choose **Save Changes**), so there is nothing to run afterwards. The warning left says no flow uses the screen yet: [write one](/tutorials/flows/), or add the screen to a flow you have.

## Rename or remove it

With no region selected, **Rename or remove** at the foot of the screen's fields gives the screen another ID, and changes every link and flow that names it. **Remove screen** lists what would be left pointing at nothing before you confirm.

<figure class="shot">
  <a href="/tutorials/screens/rename.webp"><img src="/tutorials/screens/rename.webp" width="1400" height="880" alt="Rename or remove open in the Inspector for plants.history, with the new ID plants.waterings typed." loading="lazy" decoding="async"></a>
  <figcaption>Undo puts either change back.</figcaption>
</figure>

## From the command line

The same screen, written by hand in `docs/flows/screens.yaml`:

```yaml title="docs/flows/screens.yaml"
plants.history:
  title: Watering history
  area: plants
  purpose: Every time this plant was watered, newest first.
  presentation: push
  status: proposed
  layout:
    - {region: title, kind: header, label: Watering history}
    - {region: last-watered, kind: text, label: Last watered 2 days ago}
    - {region: waterings, kind: list, label: 'Every watering, newest first'}
    - {region: water-now, kind: primary-action, label: Water now, to: plants.detail}
```

```sh
starboard fmt
starboard generate
starboard lint
```
