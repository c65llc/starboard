---
title: "widget-base-collision"
description: "A widget in screens.yaml has the ID of a widget of the extended base, and extends.overrides does not say it is redefined on purpose."
---

# widget-base-collision

## What it catches

A widget under `widgets` in the app's `screens.yaml` whose ID is also a
widget of the base `starboard.yaml` extends, when `extends.overrides` has
no entry for it. The finding is on the app's widget, and names the base.

## Why it matters

A base's widgets are shared: every app that extends it gets the same
header, tab bar or card. An app that defines a widget of the same name
replaces the base's, and its screens stop following the base when it
changes. That can be the point, but it should never happen by accident,
such as when a base adds a widget whose name an app already uses. The app's
widget is used either way. This is a correctness rule: it is always an
error.

## How to fix

Rename the app's widget if it is not meant to be the base's. To redefine the
base's widget on purpose, add it to `extends.overrides` with the reason:

```yaml
extends:
  overrides:
    - widget: app-header
      reason: The trip planner's header carries the trip switcher.
```

## Example

The app defines `app-header`, which the base defines too:

<!-- example: starboard.yaml -->
```yaml
version: 1
platforms:
  ios:
    formFactors: [phone]
  web:
    formFactors: [web-wide]
areas: [trip, activity]
extends:
  name: shell
  repo: https://github.com/example/design-base.git
  commit: 254d15f0123456789abcdef0123456789abcdef0
  path: design/shell
```

<!-- given: .starboard/base/shell/screens.yaml -->
```yaml
widgets:
  app-header:
    title: App header
    layout:
      - region: header
        kind: header
        label: Trip planner
```

<!-- given: starboard.lock.json -->
```json
{
  "version": 1,
  "extends": {
    "name": "shell",
    "repo": "https://github.com/example/design-base.git",
    "commit": "254d15f0123456789abcdef0123456789abcdef0",
    "path": "design/shell",
    "digest": "sha256:7095a530a7ad5ccb076ea9d1d3307f66bfc5e0ae1cad0f15b48c0c19d7113c77"
  },
  "widgets": [
    "app-header"
  ]
}
```

<!-- given: docs/flows/screens.yaml -->
```yaml
screens:
  trip.plans:
    title: Plans
    area: trip
    presentation: root
    layout:
      - {region: top, widget: app-header}
widgets:
  app-header:
    title: App header
    layout:
      - region: header
        kind: section
        children:
          - {region: title, kind: header, label: Trips}
          - {region: switch, kind: primary-action, label: Switch trip}
```

Say that the app redefines it on purpose:

<!-- fixed: starboard.yaml -->
```yaml
version: 1
platforms:
  ios:
    formFactors: [phone]
  web:
    formFactors: [web-wide]
areas: [trip, activity]
extends:
  name: shell
  repo: https://github.com/example/design-base.git
  commit: 254d15f0123456789abcdef0123456789abcdef0
  path: design/shell
  overrides:
    - widget: app-header
      reason: The trip planner's header carries the trip switcher.
```
