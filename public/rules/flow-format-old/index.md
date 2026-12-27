---
title: "flow-format-old"
description: "A flow is in the older format, with a Mermaid diagram or a Steps heading in place of sections."
---

# flow-format-old

## What it catches

A flow with no `starboard-flow` block. Before flows had
[sections](../../reference/flow-files/#sections), a flow drew its path as a
fenced `mermaid` flowchart and listed its steps under a heading named
`Steps`. Starboard still reads such a flow, checks it and walks through it.

## Why it matters

The app edits a flow's path, description and steps only when they are
sections, so an older flow can be read there but not changed until it is
converted.

## How to fix

Run `starboard migrate flows`, or choose Convert on the flow in the app.
Both keep every screen, arrow, label and step, and leave alone a diagram
they cannot convert whole, such as one with a subgraph, saying why. For
such a flow, simplify the diagram first or write the path by hand.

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

The path is a Mermaid flowchart and the steps are under a heading:

<!-- example: docs/flows/flows/add-activity.md -->
````markdown
---
id: add-activity
title: Add an activity
status: proposed
entry: trip.timeline
---

A traveller adds a dinner to the trip.

```mermaid
flowchart TD
  A["@trip.timeline"] -->|"@trip.timeline#add"| B["@activity.editor"]
```

## Steps

1. Tap @trip.timeline#add.
2. Fill in @activity.editor and save.
````

After `starboard migrate flows`:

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

## Configuration

`flow-format-old` is a quality rule. Its default severity is `warn`: lint reports it,
and `starboard lint` still passes unless you run it with `--strict`. Change
its severity under `lint.rules` in `starboard.yaml` to `error`, `warn` or
`off`:

```yaml
lint:
  rules:
    flow-format-old: error
```
