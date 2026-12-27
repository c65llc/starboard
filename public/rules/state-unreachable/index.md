---
title: "state-unreachable"
description: "A screen state other than the first is set by no set-state on the screen and opened by no link."
---

# state-unreachable

## What it catches

A state listed under a screen's `states`, other than the first, that
nothing moves the screen to: no `on` entry on the screen has
`action: set-state` with that state, and no `navigate` or `open` entry on
any screen opens it with `state:` set to it. The first state is the one
the screen opens in, so it needs nothing to reach it.

A project in which no `on` entry sets or opens a state anywhere is using
`states` as notes for readers, and is not checked: the rule starts once a
project models how its screens move between states.

## Why it matters

A state nobody can reach is drawn in the catalog and shown in Play's state
picker, but a person using the app never sees it. Either an interaction is
missing, or the state is left over from an earlier design.

## How to fix

Add the interaction that leads there, such as a button that sets it, or a
link from another screen that opens the screen in it. If the state is gone,
remove it from `states` and from every `in`.

## Example

Adding an item fills the cart, but nothing ever moves it to checking out:

<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.cart:
    title: Cart
    area: trip
    presentation: root
    states: [empty, filled, checking-out]
    layout:
      - {region: note, kind: text, label: Your cart is empty, in: [empty]}
      - region: add
        kind: action
        label: Add a sample item
        on:
          - {trigger: tap, action: set-state, state: filled}
      - {region: checkout, kind: primary-action, label: Check out, in: [filled]}
```

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.cart:
    title: Cart
    area: trip
    presentation: root
    states: [empty, filled, checking-out]
    layout:
      - {region: note, kind: text, label: Your cart is empty, in: [empty]}
      - region: add
        kind: action
        label: Add a sample item
        on:
          - {trigger: tap, action: set-state, state: filled}
      - region: checkout
        kind: primary-action
        label: Check out
        in: [filled]
        on:
          - {trigger: tap, action: set-state, state: checking-out}
```

## Configuration

`state-unreachable` is a quality rule. Its default severity is `warn`: lint reports it,
and `starboard lint` still passes unless you run it with `--strict`. Change
its severity under `lint.rules` in `starboard.yaml` to `error`, `warn` or
`off`:

```yaml
lint:
  rules:
    state-unreachable: off
```
