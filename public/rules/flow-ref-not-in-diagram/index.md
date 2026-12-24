---
title: "flow-ref-not-in-diagram"
description: "A flow refers to a screen that its path does not visit."
---

# flow-ref-not-in-diagram

## What it catches

An `@` reference in a flow's description or steps to a screen that the
flow's [path](../../reference/flow-files/#the-path) does not visit.
A reference to a region counts as its screen: `@trip.timeline#add` in a step
needs only `@trip.timeline` in the path. Each missing screen is reported
once, at its first reference. A flow with an empty path is not checked. An
older flow's Mermaid diagram is checked the same way.

## Why it matters

The path is the flow at a glance. A screen the steps visit but the path
leaves out makes the two tell different stories, and a reader who trusts
the picture misses a step.

## How to fix

Add the move that leads to the screen, such as
`#save -> @activity.detail` under the screen it leaves. In the app, drag the
screen onto the flow. If the step does not really go to that screen, correct
the reference.

## Example

The timeline opens the editor, which saves to the activity:

<!-- given: docs/flows/screens.yaml -->
```yaml
screens:
  trip.timeline:
    title: Timeline
    area: trip
    presentation: root
    layout:
      - {region: add, kind: primary-action, label: Add activity, to: activity.editor}
  activity.detail:
    title: Activity
    area: activity
    presentation: push
  activity.editor:
    title: Edit activity
    area: activity
    presentation: sheet
    layout:
      - {region: save, kind: primary-action, label: Save, to: activity.detail}
```

The steps end on the activity's detail screen, which the path does not
visit:

<!-- example: docs/flows/flows/add-activity.md -->
````markdown
---
id: add-activity
title: Add an activity
status: proposed
entry: trip.timeline
---

---

```starboard-flow
@trip.timeline
  #add -> @activity.editor
```

---

1. Tap @trip.timeline#add.
2. Fill in @activity.editor and save.
3. Review it on @activity.detail.
````

<!-- fixed: docs/flows/flows/add-activity.md -->
````markdown
---
id: add-activity
title: Add an activity
status: proposed
entry: trip.timeline
---

---

```starboard-flow
@trip.timeline
  #add -> @activity.editor

@activity.editor
  #save -> @activity.detail
```

---

1. Tap @trip.timeline#add.
2. Fill in @activity.editor and save.
3. Review it on @activity.detail.
````

## Configuration

`flow-ref-not-in-diagram` is a quality rule. Its default severity is `warn`: lint reports it,
and `starboard lint` still passes unless you run it with `--strict`. Change
its severity under `lint.rules` in `starboard.yaml` to `error`, `warn` or
`off`:

```yaml
lint:
  rules:
    flow-ref-not-in-diagram: error
```
