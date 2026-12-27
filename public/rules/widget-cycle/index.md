---
title: "widget-cycle"
description: "A widget contains an instance of itself, directly or through another widget."
---

# widget-cycle

## What it catches

A widget whose layout holds an instance of itself, or of another widget that
in turn holds the first. The cycle is reported once, at the widget that comes
first by ID, naming every widget in it: `b-card → b-row → b-card`.

## Why it matters

Expanding an instance copies its widget, and a widget inside itself would
copy forever. The instances in a cycle are left unexpanded, so they have no
kind and draw as empty boxes. This is a correctness rule: it is always an
error.

## How to fix

Remove the instance that closes the loop. If two widgets share a part, make
that part a third widget that both use.

## Example

A card holds a row, and the row holds the card:

<!-- example: docs/flows/screens.yaml -->
```yaml
widgets:
  b-card:
    title: Card
    layout:
      - region: card
        kind: section
        children:
          - {region: row, widget: b-row}
  b-row:
    title: Row
    layout:
      - region: row
        kind: row
        children:
          - {region: card, widget: b-card}
```

The row holds plain regions instead:

<!-- fixed: docs/flows/screens.yaml -->
```yaml
widgets:
  b-card:
    title: Card
    layout:
      - region: card
        kind: section
        children:
          - {region: row, widget: b-row}
  b-row:
    title: Row
    layout:
      - region: row
        kind: row
        children:
          - {region: label, kind: text, label: Detail}
```
