---
title: "after-without-pause"
description: "Content moves on by itself on an after: trigger, and its region has no tap or focus entry to stop it."
---

# after-without-pause

## What it catches

An `on` entry with an `after:` trigger whose action keeps the person on the
screen (`set-state`, `scroll-to`, `reveal` or `toggle`), such as a carousel
that advances every five seconds, on a region or nav item that has no `tap` or
`focus` entry of its own.

## Why it matters

Content that moves, scrolls or changes by itself is hard to read for anyone
who reads slowly or is distracted by motion. WCAG 2.2.2 (Pause, Stop, Hide)
asks that a person can pause it. The `tap` or `focus` entry is where the
design says how.

## How to fix

Add an entry to the same region that a person uses to stop it: a `tap`
that sets a paused state, or a `focus` entry, so that moving into the
content holds it still.

## Example

A carousel advances on its own, with no way to stop it:

<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.home:
    title: Home
    area: trip
    presentation: root
    states: [playing, paused]
    layout:
      - region: offers
        kind: carousel
        on:
          - {trigger: "after:5s", action: scroll-to, target: next}
        children:
          - {region: first, kind: card}
          - {region: next, kind: card}
```

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.home:
    title: Home
    area: trip
    presentation: root
    states: [playing, paused]
    layout:
      - region: offers
        kind: carousel
        on:
          - {trigger: "after:5s", action: scroll-to, target: next}
          - {trigger: tap, action: set-state, state: paused}
        children:
          - {region: first, kind: card}
          - {region: next, kind: card}
```

## Configuration

`after-without-pause` is a quality rule. Its default severity is `warn`: lint reports it,
and `starboard lint` still passes unless you run it with `--strict`. Change
its severity under `lint.rules` in `starboard.yaml` to `error`, `warn` or
`off`:

```yaml
lint:
  rules:
    after-without-pause: off
```
