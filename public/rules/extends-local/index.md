---
title: "extends-local"
description: "The base is read from a working tree in place of its pinned commit."
---

# extends-local

## What it catches

A base that the `starboard` CLI reads from a working tree instead of from
the commit `starboard.yaml` pins:

- `STARBOARD_EXTENDS_DIR` names a checkout of the base's repository (its
  root, even when `extends.path` puts the base in a folder of it);
- with `repo: .`, the clone does not have the pinned commit (a shallow
  checkout, or a pin a squash merge left behind), so the project's own
  working tree is read.

The finding is on the `extends` line of `starboard.yaml`, and names the
directory and the commit it replaces.

## Why it matters

`STARBOARD_EXTENDS_DIR` is for working on a base and an app together: the
app lints and renders over the base's uncommitted changes. What that run
checks is not what the pin says, so nothing it reports holds for the app as
committed. The warning makes sure the override is never on by accident. It
is a warning so local work is not blocked; `starboard lint --strict` makes
it fail, so a CI run with the variable set fails.

## How to fix

When the base change is ready, commit and push it in the base, run
`starboard extends update` to move the pin to it, and unset
`STARBOARD_EXTENDS_DIR`. With `repo: .`, fetch the pinned commit
(`fetch-depth: 0` in CI, or `git fetch origin <commit>`), or move the pin
to a commit the branch has with `starboard extends update`.

## Example

```text
starboard.yaml:8: extends-local: base "shell" (path design/shell) is read from the working tree at /home/me/src/design-base (STARBOARD_EXTENDS_DIR), not from the pinned commit 254d15f0123456789abcdef0123456789abcdef0 of https://github.com/example/design-base.git
```

Unset `STARBOARD_EXTENDS_DIR` once the pin names the base change.

## Configuration

`extends-local` is a quality rule. Its default severity is `warn`: lint
reports it, and `starboard lint` still passes unless you run it with
`--strict`. Change its severity under `lint.rules` in `starboard.yaml` to
`error`, `warn` or `off`:

```yaml
lint:
  rules:
    extends-local: error
```
