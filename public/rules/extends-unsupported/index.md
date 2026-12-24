---
title: "extends-unsupported"
description: "A build of Starboard with no git, such as the web, desktop or VS Code app, finds no vendored copy of the base."
---

# extends-unsupported

## What it catches

A project whose `starboard.yaml` extends a base, opened in a build of
Starboard that cannot run git (the web, desktop and VS Code apps), when the
project has no vendored copy of the base in `.starboard/base/<name>/`.
The finding is on the `extends` line of `starboard.yaml`.

## Why it matters

The apps read the base only from the vendored copy that `starboard extends
vendor` writes; they never fetch a repository. With no copy, the base's
widgets are unknown, so the screens that place them cannot be drawn. The
`starboard` CLI reads the base from git and does not report this rule.
This is a correctness rule: it is always an error.

## How to fix

Run `starboard extends vendor` with the CLI, and commit
`.starboard/base/<name>/` and `starboard.lock.json`. Run it again after
each `starboard extends update`.

## Example

The project extends `shell` but has no vendored copy, so the apps cannot
read it:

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

Vendor the base. `starboard extends vendor` writes the base's files and the
lock:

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
