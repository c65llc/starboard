---
title: "widget-tokens-missing"
description: "A widget's tokens names a set the design system's contract has no token of."
---

# widget-tokens-missing

## What it catches

A widget whose `tokens` names a widget the linked design system has declared
no tokens for. `tokens` says which Airframe widget the widget's style picks
were declared as: `airframe widget declare` mints one semantic token per
styled part, and `starboard widget link` points the picks at them and sets
`tokens`.

Nothing is reported when no design system is linked, or when its contract
cannot be used ([design-missing](../design-missing/) says why).

## Why it matters

The widget claims a home in the design system that is not there: the
declare step was never run, its tokens were removed, or the contract was not
rebuilt after it. The picks still draw, but the design system no longer
knows about the widget.

## How to fix

Run `airframe widget declare <id>` and then `airframe build`, so the
contract lists the widget's tokens. If the widget should not be part of the
design system, remove `tokens`.

## Example

The design system declared no tokens for the price card:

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
    "surface-raised": {"type": "color", "value": {"colorSpace": "srgb", "components": [1, 1, 1]}}
  }
}
```

<!-- example: docs/flows/screens.yaml -->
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
    tokens: price-card
    layout:
      - {region: card, kind: card, label: Pro plan, style: {surface: surface-raised}}
```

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
      - {region: card, kind: card, label: Pro plan, style: {surface: surface-raised}}
```

## Configuration

`widget-tokens-missing` is a quality rule. Its default severity is `warn`: lint reports it,
and `starboard lint` still passes unless you run it with `--strict`. Change
its severity under `lint.rules` in `starboard.yaml` to `error`, `warn` or
`off`:

```yaml
lint:
  rules:
    widget-tokens-missing: error
```
