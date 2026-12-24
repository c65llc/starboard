---
title: "widget-unknown"
description: "A region is an instance of a widget that is not defined under widgets."
---

# widget-unknown

## What it catches

A region written with `widget:` whose widget is not defined under `widgets`
in `screens.yaml`. The finding is on the instance's line, and the message
lists the widgets that are defined.

## Why it matters

An instance takes its kind and everything inside it from its widget. With no
widget to copy, the region has no kind, so it cannot be drawn, and its links
and inner regions are missing from the app map and from flows. This is a
correctness rule: it is always an error.

## How to fix

Correct the widget's name, or define the widget under `widgets`.

## Example

The screen uses `price-cards`, but the widget is `price-card`:

<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.plans:
    title: Plans
    area: trip
    presentation: root
    layout:
      - {region: pro, widget: price-cards}
widgets:
  price-card:
    title: Price card
    layout:
      - region: card
        kind: section
        children:
          - {region: name, kind: header, label: Plan name}
          - {region: choose, kind: primary-action, label: Choose plan}
```

Name the widget that is defined:

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.plans:
    title: Plans
    area: trip
    presentation: root
    layout:
      - {region: pro, widget: price-card}
widgets:
  price-card:
    title: Price card
    layout:
      - region: card
        kind: section
        children:
          - {region: name, kind: header, label: Plan name}
          - {region: choose, kind: primary-action, label: Choose plan}
```
