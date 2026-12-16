---
title: "Sharing widgets with a base"
description: "Pin a base folder of shared widgets in starboard.yaml with extends, place its widgets in several apps, vendor it for the web, desktop and VS Code apps, redefine one on purpose, and move the pin."
---

# Sharing widgets with a base

Several apps often share the same pieces of screen: a header, a tab bar, an
account menu. Starboard's [widgets](../../reference/screens-yaml/#widgets)
let one project define such a piece once and place it as instances, but
the definition lives in that project's `screens.yaml`. Copied into a second
app, the two copies drift.

With `extends`, an app's `starboard.yaml` names a **base**: a folder in
another repository, or in the same one, pinned at one commit. The widgets
the base's `screens.yaml` defines become the app's **base widgets**. The
app's screens place them as instances exactly like its own widgets; they
are read-only in the app, and change only when the base changes and the
app moves its pin.

## The base

A base is a folder holding a `screens.yaml` whose top-level `widgets` are
the shared ones. It is usually an ordinary Starboard project of its own,
with screens that show the widgets in use, linted by its own CI. Only its
`widgets` are shared: its screens, flows and `starboard.yaml` are not.

```yaml
widgets:
  app-header:
    title: App header
    layout:
      - region: header
        kind: header
        label: Trip planner
```

A base widget may place another of the base's widgets, and may use the
design tokens of the app's linked design system like any widget.

## Extending it

Add an `extends` block to the app's `starboard.yaml`:

```yaml
extends:
  name: shell
  repo: https://github.com/example/design-base.git
  commit: 254d15f0123456789abcdef0123456789abcdef0
  path: design/shell
```

- `name` names the base in messages and names its vendored copy.
- `repo` is anything `git clone` takes, a path relative to the app, or `.`
  for the app's own repository.
- `commit` is a full commit. A branch or a tag is refused, so the base the
  app reads never moves under it: run `starboard extends update` to move
  the pin.
- `path` is the base's folder in its repository. Leave it out when the
  base is at the repository's root.

The [starboard.yaml reference](../../reference/starboard-yaml/#extends)
lists every key.

Then place the base's widgets in the app's screens:

```yaml
screens:
  trip.plans:
    title: Plans
    area: trip
    presentation: root
    layout:
      - {region: top, widget: app-header}
```

`starboard lint`, `render`, `generate` and the MCP server read the base at
the pin, from git. The first run clones the base's repository into the
cache; later runs read the cache, so they work offline. An instance of a
base widget can `set` its regions like any instance, and `starboard render
--widget app-header` draws the base widget on its own.

## Vendoring it for the apps

The web, desktop and VS Code apps run Starboard without git, so they cannot
fetch the base. They read a copy of it, committed with the app, instead.
Run `starboard extends vendor`: it writes the base's files at the pin to
`.starboard/base/shell/`, and `starboard.lock.json`, which records the pin
and a digest of those files. Commit both.

In the apps, the Library lists the base's widgets in their own group, named
after the base, with their thumbnails. They can be placed like any widget,
but not edited: the inspector and the agent's tools refuse a change to a
base widget, and the apps never write into `.starboard/`.

`starboard lint` checks the copy against the pin, and the apps check it
against the lock, so an edited or out-of-date copy is
[extends-vendor-stale](../../rules/extends-vendor-stale/). A project
opened in an app without a copy is
[extends-unsupported](../../rules/extends-unsupported/). Nothing in
`.starboard/` is ever the app's own: a platform's `screenFiles` never match
there.

## Redefining a base widget

A widget in the app's `screens.yaml` with the ID of a base widget replaces
it, and the app's screens stop following the base for it. That is an error,
[widget-base-collision](../../rules/widget-base-collision/), unless
`extends.overrides` says it is on purpose:

```yaml
extends:
  name: shell
  repo: https://github.com/example/design-base.git
  commit: 254d15f0123456789abcdef0123456789abcdef0
  path: design/shell
  overrides:
    - widget: app-header
      reason: The trip planner's header carries the trip switcher.
```

The reason is required, so the next person to read the file knows why the
app does not follow the base. An override of a widget that the base does
not define, or that the app does not redefine, is
[extends-invalid](../../rules/extends-invalid/): remove it.

## Moving the pin

When the base changes, run `starboard extends update` in the app. It
resolves the base's `HEAD`, or the commit, branch or tag `--to` names,
loads the app over the base there, and reports the base's widgets that were
added, removed and changed, with the number of the app's instances of each
removed widget. Then it rewrites `extends.commit` and, when the app has a
vendored copy, vendors the new pin. `--dry-run` prints the report and
writes nothing. Run `starboard lint` after it, and commit `starboard.yaml`,
`.starboard/base/` and `starboard.lock.json` together.

## A base in the same repository

With `repo: .`, the base is a folder of the app's own repository, such as a
`design/shell` folder beside several apps' folders. It is still read at the
pinned commit, from the repository's own objects, so a change to the base
reaches the apps only when each moves its pin. A shallow clone may lack the
pinned commit: the base is then read from the working tree, with an
[extends-local](../../rules/extends-local/) warning, and CI should fetch
the full history.

## Developing a base and an app together

Set `STARBOARD_EXTENDS_DIR` to a checkout of the base's repository (its
root) and the CLI reads the base from that working tree, uncommitted
changes included, in place of the pin. Every command then warns with
[extends-local](../../rules/extends-local/), and `starboard lint --strict`
fails, so the override is never left on by accident. `starboard extends
vendor` and `update` refuse to run while it is set. When the base change is
ready, commit and push it, unset the variable, and move the pin.

## Fetching, the cache and CI

`starboard extends fetch` fetches the pin into the cache ahead of time, and
`starboard extends status` prints the pin, the cache and the state of the
vendored copy. The cache is `$STARBOARD_CACHE`, or `starboard/extends` in
the user cache folder. With `STARBOARD_OFFLINE` set, nothing is fetched.

In CI, the job that runs `starboard lint` needs read access to the base's
repository, through the credentials git already uses. A base that cannot be
fetched is [extends-unavailable](../../rules/extends-unavailable/), reported
once on the `extends` line, not on every instance of its widgets.

## Limits

- An app extends one base, and a base cannot extend another.
- Only the base's `widgets` are shared. Its screens, flows, areas and design
  link are not.
- The app's linked design system styles the base's widgets: a base widget's
  `tokens` and style picks name tokens of the app's design system.
