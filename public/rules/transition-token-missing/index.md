---
title: "transition-token-missing"
description: "A transition names a token the linked design system's contract does not have, or one that is not a transition."
---

# transition-token-missing

## What it catches

A `transition` that the linked design system cannot play:

- on a region, a nav item or an `on` entry in `screens.yaml`, written as
  `@token:<name>`;
- under `design.transitions` in `starboard.yaml`, the default for links to
  screens of one presentation.

It reports a token the design system's token contract does not have, a
token that is not of type `transition`, such as a bare `duration`, and a
transition token whose value Play cannot read, in its base value or in any
mode's: a duration in a unit other than `ms` or `s`, or one too long to
hold, or a timing function that is not four numbers with x values from 0
to 1. A
transition in a widget is reported once, where the widget is written; one
in a widget from an extended base is reported on the `extends` line, since
the base's widgets must use this project's tokens.

Nothing is reported when no design system is linked, or when its contract
cannot be used ([design-missing](../design-missing/) says why).

## Why it matters

Play animates each change with the transition named for it. A token that is
not there, or is not a transition, leaves the change with no timing, so the
prototype quietly stops showing the motion the design asks for. Gantry's
motion checks compare the built app against the same token. This is a
correctness rule: it is always an error.

## How to fix

Name a `transition` token the contract has. Airframe writes them from
v0.27.0; if the token is new in the design system, run `airframe build` so
the contract lists it.

## Example

The checkout button names the duration, not the transition built from it:

<!-- given: starboard.yaml -->
```yaml
version: 1
platforms:
  ios:
    formFactors: [phone]
areas: [trip]
design:
  path: brand
```

<!-- given: brand/airframe.yaml -->
```yaml
version: 1
platforms:
  web: {emit: [json]}
```

<!-- given: brand/design-system/generated/json/tokens.json -->
```json
{
  "version": 1,
  "modes": {},
  "tokens": {
    "duration-short": {"type": "duration", "value": {"value": 150, "unit": "ms"}},
    "checkout-push": {"type": "transition", "value": {"duration": {"value": 150, "unit": "ms"}, "delay": {"value": 0, "unit": "ms"}, "timingFunction": [0.2, 0, 0, 1]}}
  }
}
```

<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.cart:
    title: Cart
    area: trip
    presentation: root
    layout:
      - region: checkout
        kind: primary-action
        label: Check out
        to: trip.pay
        transition: "@token:duration-short"
  trip.pay:
    title: Pay
    area: trip
    presentation: push
```

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.cart:
    title: Cart
    area: trip
    presentation: root
    layout:
      - region: checkout
        kind: primary-action
        label: Check out
        to: trip.pay
        transition: "@token:checkout-push"
  trip.pay:
    title: Pay
    area: trip
    presentation: push
```
