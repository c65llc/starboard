---
title: "comp-missing"
description: "A shipped screen has no comp while other screens in its area do."
---

# comp-missing

## What it catches

A screen shipped on at least one platform that has no `comp`, in an area
where another screen has one. Areas with no comps at all are not checked,
so a project adopts comps one area at a time, and proposed screens are
exempt until they ship. A screen with `comp: pending` is not reported, and
a pending comp does not count as an area's comp.

## Why it matters

Once an area is designed in comps, a screen in it with no comp has nothing
to be compared with: it can drift from the rest of the area's look and no
check, review or fidelity pass will notice. Usually the comp exists but was
never committed, or the screen was added after the comps were drawn.

## How to fix

Commit the screen's comp and name it in `comp`, one path for every form
factor or one per form factor. If the screen has no design of its own, point
`comp` at the nearest board that shows it.

If the comp is still to be made, such as a new screen's that the comps job
will capture, write `comp: pending`. The screen's page says so until
`starboard capture --comps` writes the comp and replaces `pending` with its
paths. Quoted, `"pending"` is a path like any other.

## Example

<!-- exists: docs/design/comps/timeline.png -->
<!-- exists: docs/design/comps/map.png -->
<!-- example: docs/flows/screens.yaml -->
```yaml
screens:
  trip.map:
    title: Map
    area: trip
    purpose: Where each of the trip's activities is.
    presentation: push
  trip.timeline:
    title: Timeline
    area: trip
    purpose: The trip's days in order, with each day's activities.
    presentation: root
    comp: docs/design/comps/timeline.png
    layout:
      - {region: map, kind: action, label: Map, to: trip.map}
```

<!-- fixed: docs/flows/screens.yaml -->
```yaml
screens:
  trip.map:
    title: Map
    area: trip
    purpose: Where each of the trip's activities is.
    presentation: push
    comp: docs/design/comps/map.png
  trip.timeline:
    title: Timeline
    area: trip
    purpose: The trip's days in order, with each day's activities.
    presentation: root
    comp: docs/design/comps/timeline.png
    layout:
      - {region: map, kind: action, label: Map, to: trip.map}
```

## Configuration

`comp-missing` is a quality rule. Its default severity is `warn`: lint reports it,
and `starboard lint` still passes unless you run it with `--strict`. Change
its severity under `lint.rules` in `starboard.yaml` to `error`, `warn` or
`off`:

```yaml
lint:
  rules:
    comp-missing: error
```
