---
title: "flow-section-invalid"
description: "A flow's sections are not in their places, or a line of its path cannot be read."
---

# flow-section-invalid

## What it catches

In a flow with a `starboard-flow` block: a missing `---` line before or
after the block, a second block, a block that is never closed, or text in
the last section that is not a numbered step. It also reports each line of
the block that is not a place or a move, a move with no place above it, and
a region on a quoted moment, which has none.

## Why it matters

A line Starboard cannot read is a screen or a move missing from the flow,
from its picture and from every check on it.

## How to fix

The message says what the line should be. [Flow files](../../reference/flow-files/)
gives the whole format. Text that belongs after the steps, such as how a
platform differs, goes in the description.

## Example

A flow over these two screens:

<!-- given: docs/flows/screens.yaml -->
```yaml
screens:
  trip.timeline:
    title: Timeline
    area: trip
    presentation: root
    layout:
      - {region: add, kind: primary-action, label: Add activity, to: activity.editor}
  activity.editor:
    title: Edit activity
    area: activity
    presentation: sheet
```

The move is missing its arrow:

<!-- example: docs/flows/flows/add-activity.md -->
````markdown
---
id: add-activity
title: Add an activity
status: proposed
entry: trip.timeline
---

A traveller adds a dinner to the trip.

---

```starboard-flow
@trip.timeline
  #add to @activity.editor
```

---

1. Tap @trip.timeline#add.
2. Fill in @activity.editor and save.
````

With the arrow, the move reads:

<!-- fixed: docs/flows/flows/add-activity.md -->
````markdown
---
id: add-activity
title: Add an activity
status: proposed
entry: trip.timeline
---

A traveller adds a dinner to the trip.

---

```starboard-flow
@trip.timeline
  #add -> @activity.editor
```

---

1. Tap @trip.timeline#add.
2. Fill in @activity.editor and save.
````
