---
title: "state-unknown"
description: "A region's in, a set-state, or a navigate or open names a state its screen does not declare in states."
---

# state-unknown

## What it catches

A state that is not listed under `states` of the screen it belongs to:

- a region's `in`, which says which of its screen's states it shows in: an
  empty-cart note shows only in `empty`, the list of items only in `filled`;
- an `on` entry's `set-state`, which moves its own screen to a state;
- a `navigate` or `open` entry's `state`, which opens the screen it leads to
  in that state.

Every layout tree is checked: the default `layout` and each override under
`layouts`.

## Why it matters

A region shown only in a state the screen never enters is never drawn: the
catalog draws one wireframe per declared state, and Play only moves between
declared states. It usually means a typo, or a state that was renamed in
`states` but not where it is used. This is a correctness rule: it is always
an error.

## How to fix

Name one of the screen's states, or add the state to `states`. The first
state listed is the one the screen opens in.

## Example

The cart shows its note in a state it does not declare:

<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.cart:
    title: Cart
    area: trip
    presentation: root
    states: [filled]
    layout:
      - {region: note, kind: text, label: Your cart is empty, in: [empty]}
      - {region: items, kind: list, in: [filled]}
```

Declare it, first, since the cart opens empty:

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.cart:
    title: Cart
    area: trip
    presentation: root
    states: [empty, filled]
    layout:
      - {region: note, kind: text, label: Your cart is empty, in: [empty]}
      - {region: items, kind: list, in: [filled]}
```
