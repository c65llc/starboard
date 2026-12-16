---
title: Reuse a widget
description: Define a group of regions once as a widget, place it on many screens, change its labels per use, and tie its styles to your design system's tokens.
art:
  image: /tutorials/widgets/placed.webp
  tools: [starboard]
  alt: "A widget placed on a screen as an instance, selected in the Inspector."
---

A **widget** is a piece of layout you use on more than one screen: a price
card, a search bar, a row of filters. Define it once and every screen that
places it stays the same shape; change the widget and every use changes
with it. This guide builds one, places it twice, and then ties it to an
Airframe design system. The
[Widgets reference](../../reference/screens-yaml/#widgets) has every field.

## Define it and place it

Start a project with one web platform:

<!-- verified: empty -->
```bash
starboard init --platform web
```

Delete `docs/flows/flows/example.md`, which names the screen this guide
replaces, and write `docs/flows/screens.yaml`:

<!-- verified-remove: empty docs/flows/flows/example.md -->

<!-- verified-file: empty docs/flows/screens.yaml -->
```yaml
screens:
  home.main:
    title: Plans
    area: home
    purpose: Every plan side by side, so a person can pick one.
    presentation: root
    status: proposed
    layout:
      - {region: title, kind: header, label: Choose a plan}
      - region: plans
        kind: row
        gap: 16
        children:
          - {region: basic, widget: price-card}
          - region: pro
            widget: price-card
            set:
              name: {label: Pro}
              choose: {label: Choose Pro}
widgets:
  price-card:
    title: Price card
    purpose: A plan's name, its price and the button to choose it.
    layout:
      - region: card
        kind: section
        padding: 16
        children:
          - {region: name, kind: header, label: Plan name}
          - {region: price, kind: text, label: Price / month}
          - {region: choose, kind: primary-action, label: Choose plan}
```

- The widget lives under `widgets:`. Its `layout` is exactly one root
  region, here a `section`, which holds the rest.
- Each use is an **instance**: a region with its own name and
  `widget: price-card`, and no `kind`, `label` or `children` of its own, so
  every use keeps the widget's shape.
- `set` changes a label, a `to` or its `params` inside one instance, keyed by the
  region's name in the widget. The `pro` card says **Pro** and **Choose
  Pro**; `basic` keeps the widget's own labels.
- A region inside an instance is named `instance/inner`, so a flow can
  point at one part of one use: `@home.main#pro/choose`.

Check it and draw the widget on its own:

<!-- verified: empty -->
```bash
starboard fmt
starboard generate
starboard lint
starboard render --widget price-card -o price-card.svg
```

`render --widget` draws the widget 360 pixels wide with no device frame,
the same drawing the apps' library shows beside it.

## Use it in the app


<figure class="shot">
  <a href="/tutorials/widgets/placed.webp"><img src="/tutorials/widgets/placed.webp" width="1400" height="880" alt="A plant-card widget at the top of the library and an instance of it on the plant list, selected in the Inspector." loading="lazy" decoding="async"></a>
  <figcaption>Step by step: <a href="/tutorials/widgets/">Reuse a part with a widget</a>.</figcaption>
</figure>

In the web or desktop app, the screen editor's sidebar is a library with
your widgets at the top, each with a drawing of its regions. Search for one,
then drag it onto the canvas, where a line shows where it will land, or
select a region and press Enter to add it after it. It goes in as an
instance. Its kind and labels come from the widget, so the Inspector shows
them read-only; change one use with `set` in the **Source** tab, or ask
the [agent](../agent-panel/) to place it and set its labels for you.

## Tie it to your design system

When `starboard.yaml` links an [Airframe design system](../design-systems/),
a widget can become part of it, so its surface, text and border colours
are real design tokens that every platform builds. First give the
widget's regions their [style](../design-systems/#style-one-region) picks,
such as `style: {surface: surface-raised}` on the card; each pick becomes a
token. Then:

1. In the design system's repository, run
   `airframe widget declare price-card --from-starboard <path to this project>`.
   It writes one semantic token for each styled part of the widget, such as
   `price-card-card-surface`.
2. Run `airframe build`, so the contract Starboard reads has the new
   tokens.
3. Here, run `starboard widget link price-card`. It points each of the
   widget's style picks at its token and records `tokens: price-card` on the
   widget. Add `--dry-run` to see the changes first.

The library then lists the widget under **Airframe**, and
`starboard render --theme` draws it in the design system's values. If the
design system later drops one of those tokens, lint reports
[widget-tokens-missing](../../rules/widget-tokens-missing/).

## What lint checks

- [widget-unknown](../../rules/widget-unknown/): an instance names a widget
  that is not defined.
- [widget-set-unknown](../../rules/widget-set-unknown/): `set` names a
  region the widget does not have.
- [widget-cycle](../../rules/widget-cycle/): a widget holds an instance of
  itself, directly or through another widget.
- [style-token-missing](../../rules/style-token-missing/): a style pick names
  a token the design system does not have.
