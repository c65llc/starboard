---
title: "edge-parity"
description: "A form factor's layout override drops a link that the default layout has."
---

# edge-parity

## What it catches

A screen with an override under `layouts` that has no `to` to a screen the
default `layout` links to. Each missing link is reported once per override.
Links an override adds are not reported: a wider layout often shows more.
Nor is a link to a screen whose `formFactors` leaves out the override's form
factor: a filters sheet drawn only at `web-narrow` cannot be linked to from
the `web-wide` layout, where the filters sit beside the results instead.
Nor is a link to a screen that is on none of the platforms drawing this
screen at the override's form factor: when only macOS and Windows use
`desktop` and the destination is on iOS and Android alone (`platforms`), the
desktop layout could never link to it.

## Why it matters

An override replaces the whole layout for its form factor, so it is easy to
leave out a control when redrawing it. A link the default layout has and the
override lacks means that on that form factor the destination cannot be
reached from this screen, which is rarely intended: the same app usually
goes to the same places on every screen size, just from a different control.

## How to fix

Add the missing link to the override, on whatever control leads there on
that form factor. If the destination only exists on some form factors, list them in its
`formFactors`. If the screen really cannot go there on that form factor for
another reason, say why in the screen's `purpose` or a flow; there is no
per-link exception, so a project where that is common can lower this rule's
severity.

## Example

On the web, the tab bar becomes a sidebar, and the checklist was left out:

<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.checklist:
    title: Checklist
    area: trip
    presentation: tab
  trip.timeline:
    title: Timeline
    area: trip
    presentation: tab
    layout:
      - region: tabs
        kind: tabs
        items:
          - {label: Timeline, to: trip.timeline}
          - {label: Checklist, to: trip.checklist}
    layouts:
      web-wide:
        - region: tabs
          kind: nav
          items:
            - {label: Timeline, to: trip.timeline}
```

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.checklist:
    title: Checklist
    area: trip
    presentation: tab
  trip.timeline:
    title: Timeline
    area: trip
    presentation: tab
    layout:
      - region: tabs
        kind: tabs
        items:
          - {label: Timeline, to: trip.timeline}
          - {label: Checklist, to: trip.checklist}
    layouts:
      web-wide:
        - region: tabs
          kind: nav
          items:
            - {label: Timeline, to: trip.timeline}
            - {label: Checklist, to: trip.checklist}
```

## Configuration

`edge-parity` is a quality rule. Its default severity is `warn`: lint reports it,
and `starboard lint` still passes unless you run it with `--strict`. Change
its severity under `lint.rules` in `starboard.yaml` to `error`, `warn` or
`off`:

```yaml
lint:
  rules:
    edge-parity: off
```
