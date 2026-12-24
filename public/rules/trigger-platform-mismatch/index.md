---
title: "trigger-platform-mismatch"
description: "A hover or key trigger is on a screen drawn only on touch form factors, or a swipe on one drawn only on desktops, and the region has no platformNote."
---

# trigger-platform-mismatch

## What it catches

An `on` entry whose trigger does not fit the devices its screen is drawn
on:

- `hover` or a `key:` trigger on a screen drawn only on `phone`, `tablet`
  or `watch`, which have no pointer to hover and usually no keyboard;
- a `swipe-left`, `swipe-right`, `swipe-up` or `swipe-down` on a screen
  drawn only on `desktop`, where a swipe is rare.

The form factors are the screen's own `formFactors`, or else those of its
platforms. Web form factors, and any form factor a project names itself,
may be touched or pointed at, so nothing is reported for them. An entry on
a region with a `platformNote` is not reported: the note says why.

## Why it matters

The interaction cannot happen on the device, so whatever it does is out of
reach there. A tooltip on hover never shows on a phone; a swipe-to-delete
on a desktop is found by nobody.

## How to fix

Use a trigger the device has: `tap` or `long-press` on touch, `tap`, a
`key:` or a menu on a desktop. If the screen really is meant for both, and
the form factors say otherwise, give the region a `platformNote`.

## Example

A phone-only screen shows details on hover:

<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.cart:
    title: Cart
    area: trip
    presentation: root
    platforms: [ios]
    platformNote: The web shop has its own cart page
    layout:
      - region: item
        kind: card
        on:
          - {trigger: hover, action: reveal, target: details}
        children:
          - {region: details, kind: text}
```

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.cart:
    title: Cart
    area: trip
    presentation: root
    platforms: [ios]
    platformNote: The web shop has its own cart page
    layout:
      - region: item
        kind: card
        on:
          - {trigger: long-press, action: reveal, target: details}
        children:
          - {region: details, kind: text}
```

## Configuration

`trigger-platform-mismatch` is a quality rule. Its default severity is `warn`: lint reports it,
and `starboard lint` still passes unless you run it with `--strict`. Change
its severity under `lint.rules` in `starboard.yaml` to `error`, `warn` or
`off`:

```yaml
lint:
  rules:
    trigger-platform-mismatch: off
```
