---
title: "style-token-missing"
description: "A region's style names a token the design system's contract does not have."
---

# style-token-missing

## What it catches

A region whose `style` names a token that the linked design system's token
contract does not have. A style maps a role (`surface`, `text`, `border`,
`accent`, `radius` or `font`) to the token that paints the region and its
children. A style in a widget is reported once, where the widget is written,
not at each instance.

Nothing is reported when no design system is linked, or when its contract
cannot be used ([design-missing](../design-missing/) says why).

## Why it matters

The region would draw in the project's role token instead, so the wireframe
quietly stops showing the design the style asks for, typically after a token
is renamed.

## How to fix

Name a token the contract has. If the token is new in the design system, run
`airframe build` so the contract lists it.

## Example

The design system calls its raised surface `surface-raised`, not
`raised`:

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
      - {region: pro, kind: card, label: Pro plan, style: {surface: raised}}
```

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.plans:
    title: Plans
    area: trip
    presentation: root
    layout:
      - {region: pro, kind: card, label: Pro plan, style: {surface: surface-raised}}
```

## Configuration

`style-token-missing` is a quality rule. Its default severity is `error`: lint reports it
and `starboard lint` fails. Change its severity under `lint.rules` in
`starboard.yaml` to `error`, `warn` or `off`:

```yaml
lint:
  rules:
    style-token-missing: warn
```
