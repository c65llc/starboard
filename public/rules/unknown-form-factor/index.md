---
title: "unknown-form-factor"
description: "A platform, a layout override or a comp names a form factor that is not defined."
---

# unknown-form-factor

## What it catches

A form factor name that is neither built in nor defined under `formFactors`
in `starboard.yaml`. The built-in form factors are `phone`, `tablet`,
`desktop`, `web-narrow` and `web-wide`. It is checked in four places:

- a platform's `formFactors` list in `starboard.yaml`;
- a screen's own `formFactors` in `screens.yaml`, where each must also be a
  form factor of one of the screen's platforms;
- the keys of a screen's `layouts` overrides in `screens.yaml`, which must
  also be among the screen's `formFactors` when it lists them;
- the keys of a screen's `comp` when it is a mapping of form factor to comp.

## Why it matters

A form factor is a viewport size: the wireframes are drawn at it. A platform
that names an unknown one has nothing to draw, and a layout override keyed by
an unknown one is never drawn or checked, so the override is dead text; a
comp keyed by one is never compared with anything.
This is a correctness rule: it is always an error.

## How to fix

Correct the name to a defined form factor, or define it in `starboard.yaml`
with its size in points:

```yaml
formFactors:
  watch: {width: 198, height: 242}
```

## Example

The override is keyed by a form factor nobody defined:

<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.timeline:
    title: Timeline
    area: trip
    presentation: tab
    layout:
      - {region: title, kind: header, label: Trip name}
    layouts:
      wide:
        - {region: title, kind: header, label: Trip name · dates}
```

Key it by the form factor the web platform uses:

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.timeline:
    title: Timeline
    area: trip
    presentation: tab
    layout:
      - {region: title, kind: header, label: Trip name}
    layouts:
      web-wide:
        - {region: title, kind: header, label: Trip name · dates}
```
