---
title: "gesture-without-alternative"
description: "A swipe or drag is the only way to do something in a layout, with no tap, key or menu that does the same."
---

# gesture-without-alternative

## What it catches

An `on` entry whose trigger follows a path across the screen
(`swipe-left`, `swipe-right`, `swipe-up`, `swipe-down` or `drag`) when
nothing else in the same layout does the same thing: no other entry, with
another trigger, that has the same action and the same `to`, `state` and
`target`, and, for a `navigate`, no region or nav item linking there with
`to`. An `after:` entry does not count: a timer is not a way a person can
do it. On a screen whose regions show in some states only (`in`), the
alternative must show in every state the gesture does. A `toggle` acts on
the region or nav item it is on, so only another toggle on the same one
counts. A link that names the state its screen opens in anyway, the first,
matches one that names no state.

## Why it matters

Not everyone can perform a path gesture: someone using a switch, a head
pointer or a screen reader may not be able to swipe. WCAG 2.5.1 (Pointer
Gestures) asks that anything done by a path gesture can also be done with a
single pointer, such as a tap.

## How to fix

Add a second way to do the same: an entry with `tap`, `long-press` or a
`key:` trigger, a button, or a menu item.

## Example

Swiping a cart item is the only way to reveal its remove button:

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
        children:
          - {region: remove, kind: action, label: Remove}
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
          - {trigger: swipe-left, action: reveal, target: remove}
          - {trigger: long-press, action: reveal, target: remove}
        children:
          - {region: remove, kind: action, label: Remove}
```

## Configuration

`gesture-without-alternative` is a quality rule. Its default severity is `warn`: lint reports it,
and `starboard lint` still passes unless you run it with `--strict`. Change
its severity under `lint.rules` in `starboard.yaml` to `error`, `warn` or
`off`:

```yaml
lint:
  rules:
    gesture-without-alternative: off
```
