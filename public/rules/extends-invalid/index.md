---
title: "extends-invalid"
description: "The extends block in starboard.yaml is malformed, or the base it names cannot be used."
---

# extends-invalid

## What it catches

An `extends` block in `starboard.yaml` that Starboard cannot use. Either the
block itself is wrong, or the base it names is:

- a field is missing or has the wrong form: `name` is not a lowercase name,
  `commit` is not a full 40-character commit, `path` leaves the repository,
  or an entry under `overrides` has no `widget` or no `reason`;
- `path` names no folder at the pinned commit, or the folder has no
  `screens.yaml`, or its `screens.yaml` does not load;
- the base is the project's own content (`repo: .` with a `path` that is
  the project's folder);
- an entry under `overrides` names a widget the base does not define, or a
  base widget the project does not redefine.

The finding is on the `extends` line of `starboard.yaml`, and the message
says what is wrong.

## Why it matters

The base's widgets are part of the app's map: its screens place them as
instances. A base that cannot be used leaves those instances with nothing
to copy, so Starboard reports the base once, here, instead of every instance
of every base widget. This is a correctness rule: it is always an error.

## How to fix

Correct the field the message names. Pin a full commit, not a branch or a
tag: `starboard extends update` resolves a ref to its commit and writes
it. Make `path` the folder of the base's `screens.yaml`, relative to the
base repository's root. Remove an override that no longer redefines
anything.

## Example

The base is pinned to a branch, not a commit:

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
  commit: main
  path: design/shell
```

Pin the commit, as `starboard extends update` writes it, and vendor the
base with `starboard extends vendor`:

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
```

<!-- fixed: .starboard/base/shell/screens.yaml -->
```yaml
widgets:
  app-header:
    title: App header
    layout:
      - region: header
        kind: header
        label: Trip planner
```

<!-- fixed: starboard.lock.json -->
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
