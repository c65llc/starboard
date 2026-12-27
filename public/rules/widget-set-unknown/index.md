---
title: "widget-set-unknown"
description: "An instance's set names a region its widget does not have."
---

# widget-set-unknown

## What it catches

An entry under an instance's `set` whose key is not the name of a region in
the widget. `set` is keyed by the names written in the widget, such as
`choose`, not by the expanded names such as `pro/choose`. The message lists
the names the widget has.

## Why it matters

The label or link the entry gives is applied to nothing, so the instance
silently keeps the widget's own. This is a correctness rule: it is always an
error.

## How to fix

Use the name of a region in the widget, or remove the entry.

## Example

The instance sets `button`, but the widget's button is `choose`:

<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.plans:
    title: Plans
    area: trip
    presentation: root
    layout:
      - region: pro
        widget: price-card
        set:
          button: {label: Choose Pro}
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

Set the region by its name in the widget:

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.plans:
    title: Plans
    area: trip
    presentation: root
    layout:
      - region: pro
        widget: price-card
        set:
          choose: {label: Choose Pro}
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
