---
title: Give a screen its own wide layout
description: Check a screen at each form factor, override the layout for one of them, and keep the others on the shared layout.
sidebar:
  order: 7
art:
  image: /tutorials/form-factors/override.webp
  tools: [starboard]
  alt: The plant list at web-wide with its own layout, the plants section a two-column grid.
---

**[Open Greenhouse in Starboard](https://starboard.uijig.com/app/?demo=greenhouse#/screens/plants.list)** · Edits stay in this tab. [Download the project](https://uijig.com/greenhouse-example.tar.gz) for local work.

A screen's `layout` is drawn at every form factor its platforms have: for the web, `web-narrow` and `web-wide`. When one size needs a different arrangement, a `layouts` override replaces the whole layout for that form factor and leaves the others alone. The [desktop and web guide](/guides/desktop-and-web/) covers when to override and when one layout is enough.

## See the wide layout

Open **plants.list** and choose the **web-wide** tab. The shared layout, stretched, leaves the plant cards as long rows.

<figure class="shot">
  <a href="/tutorials/form-factors/wide.webp"><img src="/tutorials/form-factors/wide.webp" width="1400" height="880" alt="plants.list at web-wide using the shared layout." loading="lazy" decoding="async"></a>
  <figcaption>Every tab draws the same regions; only the size changes.</figcaption>
</figure>

## Override it

Select **Override layout for web-wide**. The tab now reads **web-wide · override** and starts from a copy of the shared layout. Select **plants**, set **Kind** to **grid** and **Gap** to 16. The app regenerates the wide wireframe when it saves.

<figure class="shot">
  <a href="/tutorials/form-factors/override.webp"><img src="/tutorials/form-factors/override.webp" width="1400" height="880" alt="plants.list at web-wide with its own layout, the plants section a grid with a 16 pixel gap." loading="lazy" decoding="async"></a>
  <figcaption>Use shared layout for web-wide drops the override again.</figcaption>
</figure>

## Check the other sizes

Choose **web-narrow**. It still uses the shared layout, unchanged.

<figure class="shot">
  <a href="/tutorials/form-factors/narrow.webp"><img src="/tutorials/form-factors/narrow.webp" width="1400" height="880" alt="plants.list at web-narrow, still the shared single-column layout." loading="lazy" decoding="async"></a>
  <figcaption>An override uses the same region names, so flows and rulings point at both.</figcaption>
</figure>

## From the command line

```yaml title="docs/flows/screens.yaml"
plants.list:
  layout:
    - {region: app-bar, kind: bar, children: [...]}
    - {region: plants, kind: section, children: [...]}
  layouts:
    web-wide:
      - {region: app-bar, kind: bar, children: [...]}
      - {region: plants, kind: grid, gap: 16, children: [...]}
```

```sh
starboard render --form-factor web-wide plants.list > wide.svg
starboard generate
```
