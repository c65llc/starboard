---
title: Reuse a part with a widget
description: Define a widget once, edit its definition, and place it on a screen as an instance that keeps the widget's shape everywhere it is used.
sidebar:
  order: 4
art:
  image: /tutorials/widgets/placed.webp
  tools: [starboard]
  alt: A plant-card widget placed on the plant list as an instance.
---

**[Open Greenhouse in Starboard](https://starboard.uijig.com/app/?demo=greenhouse#/screens/plants.list)** · Edits stay in this tab. [Download the project](https://uijig.com/greenhouse-example.tar.gz) for local work.

A widget is a part that several screens repeat, such as a card or a toolbar. It is defined once under `widgets:` in `docs/flows/screens.yaml`, and each use is an instance that keeps its shape. The [widgets guide](/guides/widgets/) covers instances, `set` and tying widgets to an Airframe design system.

## Define the widget

On any screen, choose **New widget** at the top of the library. Give it the title **Plant card** and a one-sentence purpose. The ID, `plant-card`, follows the title. **Preview** checks the draft without saving.

<figure class="shot">
  <a href="/tutorials/widgets/dialog.webp"><img src="/tutorials/widgets/dialog.webp" width="1400" height="880" alt="The New widget dialog with the ID plant-card, the title Plant card and a purpose." loading="lazy" decoding="async"></a>
  <figcaption>Screens name the widget by its ID: lower-case letters, digits and hyphens.</figcaption>
</figure>

Select **Create widget**. The editor opens the widget's definition: its own canvas and layout tree, starting with a row that holds one text. Lay it out from the library as you would a screen.

<figure class="shot">
  <a href="/tutorials/widgets/created.webp"><img src="/tutorials/widgets/created.webp" width="1400" height="880" alt="The plant-card widget definition open in the editor: a row holding one text." loading="lazy" decoding="async"></a>
  <figcaption>Back to screens returns to the screen you came from.</figcaption>
</figure>

## Place it on a screen

Choose **Back to screens**. The widget is now at the top of the library, with a drawing of its regions. Select a region in the layout (here **later-plant**), select **plant-card** in the library and press **Enter** to add an instance after it.

<figure class="shot">
  <a href="/tutorials/widgets/placed.webp"><img src="/tutorials/widgets/placed.webp" width="1400" height="880" alt="The plant list with a plant-card instance added after later-plant and selected in the Inspector." loading="lazy" decoding="async"></a>
  <figcaption>An instance takes its kind and labels from the widget; Edit plant-card definition changes every use.</figcaption>
</figure>

## From the command line

```yaml title="docs/flows/screens.yaml"
widgets:
  plant-card:
    title: Plant card
    purpose: One plant and when it next needs water.
    layout:
      - region: card
        kind: card
        children:
          - {region: name, kind: header, label: Plant name}
          - {region: due, kind: text, label: Water in 3 days}
screens:
  plants.list:
    layout:
      - region: plants
        kind: section
        children:
          - {region: monstera, widget: plant-card, set: {name: {label: Monstera}}}
```

```sh
starboard render --widget plant-card -o plant-card.svg
starboard lint
```
