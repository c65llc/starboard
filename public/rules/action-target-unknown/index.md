---
title: "action-target-unknown"
description: "A reveal or scroll-to names a region that is not in the same layout."
---

# action-target-unknown

## What it catches

An `on` entry whose action is `reveal` or `scroll-to` and whose `target`
is not the name of a region in the same layout tree: the default `layout`,
or the `layouts` override the entry is written in. A region inside an
instance of a widget is named `instance/region`, as the wireframe names it.

## Why it matters

The interaction acts on nothing: Play has no region to reveal or scroll to,
and a reader of `screens.yaml` cannot tell what the gesture was meant to
show. It usually means a typo, or a region renamed without its
interactions. This is a correctness rule: it is always an error.

## How to fix

Name a region of the same layout. A form factor's override has regions of
its own: give it the target too, or move the entry where the target is.

## Example

Swiping a cart item reveals a remove button that has another name:

<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.cart:
    title: Cart
    area: trip
    presentation: root
    layout:
      - region: item
        kind: card
        on:
          - {trigger: swipe-left, action: reveal, target: remove}
          - {trigger: long-press, action: reveal, target: remove}
        children:
          - {region: delete, kind: action, label: Remove}
```

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.cart:
    title: Cart
    area: trip
    presentation: root
    layout:
      - region: item
        kind: card
        on:
          - {trigger: swipe-left, action: reveal, target: delete}
          - {trigger: long-press, action: reveal, target: delete}
        children:
          - {region: delete, kind: action, label: Remove}
```
