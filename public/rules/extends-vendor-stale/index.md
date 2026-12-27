---
title: "extends-vendor-stale"
description: "The vendored copy of the base in .starboard/base/ is not the base at the pin starboard.yaml names."
---

# extends-vendor-stale

## What it catches

A vendored copy of the base, in `.starboard/base/<name>/`, that does not
hold the base at the commit `starboard.yaml` pins:

- a file in the copy was edited, added or removed, so its digest is not the
  one `starboard.lock.json` records;
- `starboard.lock.json` names another base, repository, commit or path
  than `starboard.yaml` does, because the pin moved and the copy was not
  vendored again;
- there is no `starboard.lock.json`, or it does not parse.

The `starboard` CLI, which reads the base from git, also checks the copy
against the files at the pin. The finding is on the `extends` line of
`starboard.yaml`.

## Why it matters

The web, desktop and VS Code apps read the base only from the vendored copy.
A stale copy shows widgets that are not the base's at the pin, so the apps
and the CLI disagree about the same project. This is a correctness rule: it
is always an error.

## How to fix

Run `starboard extends vendor` and commit `.starboard/base/<name>/` and
`starboard.lock.json`. Do not edit the vendored copy: change the widget in
the base and move the pin with `starboard extends update`, or redefine it
in the app with an override.

## Example

The base's header label was edited in the vendored copy:

<!-- given: starboard.yaml -->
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

<!-- example: .starboard/base/shell/screens.yaml -->
```yaml
widgets:
  app-header:
    title: App header
    layout:
      - region: header
        kind: header
        label: Trips
```

Vendor the base again, which restores the copy at the pin:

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
