---
title: "extends-unavailable"
description: "The base starboard.yaml extends cannot be fetched or read at its pinned commit."
---

# extends-unavailable

## What it catches

A base that the `starboard` CLI cannot read at the commit `starboard.yaml`
pins: the repository cannot be cloned or fetched, the commit is not in it,
`STARBOARD_OFFLINE` is set and the commit is not in the cache, or the
directory `STARBOARD_EXTENDS_DIR` names cannot be read. The finding is on
the `extends` line of `starboard.yaml`, and the message gives the cause and
the cache folder.

## Why it matters

The base's widgets are part of the app's map. Without them, every screen
that places a base widget is incomplete, so Starboard reports the base once
here and does not report each of its instances as `widget-unknown`. This
is a correctness rule: it is always an error.

## How to fix

Check that the repository URL is right and that git can reach it with your
credentials (`git ls-remote <repo>`), and that the commit was pushed. Fetch
once with `starboard extends fetch` before working offline. With `repo: .`,
make the clone a full one (`fetch-depth: 0` in CI) or fetch the pinned
commit.

## Example

The pinned commit was never pushed to the base's repository:

```text
starboard.yaml:8: extends-unavailable: base "shell" (https://github.com/example/design-base.git at commit 254d15f0123456789abcdef0123456789abcdef0, path design/shell) is unavailable: commit 254d15f0123456789abcdef0123456789abcdef0 is not in the repository (cache /home/me/.cache/starboard/extends)
```

Push the commit in the base's repository, or move the pin to one that was
pushed with `starboard extends update`.
