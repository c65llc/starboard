---
title: "Screens and regions"
description: "A screen is anything a person navigates to; its layout is a tree of named regions of a few fixed kinds, which Starboard draws as a wireframe."
---

# Screens and regions

## Screens

A **screen** is anything with its own layout that a person navigates to: a
pushed view, a tab, a sheet, a window, a web route, or a dialog with
meaningful content. A control inside a screen, such as a picker in its
toolbar, is not a screen: it is a region of one.

Every screen is registered in `screens.yaml` under a stable **ID** of two or
more dot-separated parts, such as `trip.timeline` or `auth.sign-in`. Each
part is lowercase letters, digits and hyphens, starting with a letter. The
ID is how flows, links and agents refer to the screen, so choose it for the
product, not for a class name, and keep it when the code moves.

From the example travel app:

```yaml
screens:
  trip.day:
    title: Day
    area: trip
    purpose: One day of the trip on its own, with its places on a map.
    presentation: push
    files:
      ios: [src/ios/Screens/Trip/DayView.swift]
      android: [src/android/DayScreen.kt]
      web: [src/web/routes/trip/day/+page.svelte]
    layout:
      - {region: title, kind: header, label: Day · date · place}
      - {region: route, kind: map, label: The day's places in order}
      - region: activities
        kind: list
        item: {kind: card, label: Time · activity, to: activity.detail}
        empty:
          label: Nothing planned this day
      - region: add
        kind: primary-action
        label: Add activity
        to: activity.add
        requires: editLogistics
```

- `title` is the screen's name for people; `area` is one of the project's
  areas.
- `purpose` is one sentence on what the screen is for. It is optional, but
  [missing-purpose](../../rules/missing-purpose/) warns without it.
- `presentation` is how a person gets there:

  | Presentation | Meaning |
  | --- | --- |
  | `root` | a starting point: the first screen, or a top-level destination |
  | `push` | pushed onto a navigation stack |
  | `tab` | one tab of a tab bar or sidebar |
  | `sheet` | a sheet or modal over another screen |
  | `dialog` | a dialog over another screen |
  | `window` | a window of its own, on the desktop |
  | `route` | a web route |

- `files` are the source files that implement the screen, per platform.
  Starboard checks that they exist
  ([file-missing](../../rules/file-missing/)), and they count toward
  reverse coverage.

A screen can also have `status`, `platforms` with a `platformNote`,
`states`, `screenshots` and per-form-factor `layouts`. The
[`screens.yaml` reference](../../reference/screens-yaml/) lists every field.

## Comps

A wireframe shows a screen's structure, not its look: a screen with the
right regions passes however it is styled. To hold a screen to its design,
commit the design comp (an image or an HTML board) and name it in `comp`,
once for every form factor or per form factor, and record `fidelity`:
whether the build was last judged to have `matched` the comp, `drifted` from
it, or been `waived` with a `fidelityNote` saying why.

```yaml
trip.day:
  title: Day
  area: trip
  presentation: push
  comp:
    phone: docs/design/comps/day-phone.png
    desktop: docs/design/comps/day.html
  fidelity: drifted
```

For a Figma-backed design, a per-form-factor entry can contain `figma` (the
frame URL), `file` (the committed PNG path) and optional `version` (an opaque
string). The local file remains the offline comp; capture does not overwrite it.
See the [source contract](../../reference/screens-yaml/#figma-comp-sources).

Starboard checks that each comp exists
([comp-unreadable](../../rules/comp-unreadable/)) and, once an area has
comps, that every shipped screen in it has one
([comp-missing](../../rules/comp-missing/)). It records `fidelity` but does
not measure it: capturing the build and comparing it with the comp is a
separate step. Generated screen pages show image comps inline and link
HTML boards.

A screen whose comp is still to be made, such as a new one whose comp
`starboard capture --comps` will take, says `comp: pending`. It is not
reported missing, so `lint --strict` stays green until the comp exists;
its screen page says the comp is pending, and `capture --comps` replaces
`pending` with the paths it writes. A pending comp has nothing to judge, so
it takes no `fidelity`.

## Regions

A screen's `layout` is a tree of **regions**: the named parts of the screen.
Each region has a **name** (`region`), unique within the layout tree, and a
**kind**. A region is written `screen#region` when you refer to it:
`trip.day#add` is the button above.

The kinds are a small fixed vocabulary that the renderer knows how to draw:

| Group | Kinds |
| --- | --- |
| containers | `column`, `row`, `section`, `bar`, `footer`, `card`, `grid`, `wrap`, `split`, `sidebar`, `scroll`, `carousel`, `overlay`, `tab-group`, `accordion`, `disclosure`, `popover`, `freeform` |
| spacing | `spacer`, `divider` |
| navigation | `tabs`, `nav` (a sidebar), `menu` |
| content | `header`, `text`, `list`, `media`, `map`, `banner`, `form`, `field` (and `card`, a container) |
| actions | `action`, `primary-action` |

Only containers hold `children`; a `grid` also has `columns`. A container's
`align`, `justify`, `padding` and `gap` lay its children out as a design
tool's auto layout does, and only a child of a `freeform` may have a fixed
`position` (see [Layout](../../reference/screens-yaml/#layout)). A `list` has an `item`, the region each of
its rows is drawn as, and an `empty` state. `tabs`, `nav` and `menu` have
`items`, each with a `label` and usually a `to`.

A region's `label` says what the content is (`Day · date · place`), not its
final copy. Copy changes often; what the region holds rarely does.

Regions also carry:

- `to`: a link to another screen, by ID. Every `to` in the registry is an
  edge of the app map, except one that is an external URL (`https://…`,
  `mailto:…`): a link to a page outside the app, such as a related tool's
  site.
- `requires`: what a person must be allowed to do to see or use it, such as
  `editLogistics`. A project can check these names against a list it keeps
  elsewhere, with a vocabulary (see the
  [`starboard.yaml` reference](../../reference/starboard-yaml/#vocabularies)).
- `status`: `proposed` for a region that is planned but not built, on a
  screen that is (see [Status](../status/)).
- `width`: for a child of a `row`, its width in pixels or a fraction such as
  `1/3`.

The [`screens.yaml` reference](../../reference/screens-yaml/) shows every
kind with the wireframe Starboard draws for it.

## Wireframes

`starboard generate` draws each screen as a grey-box wireframe, one SVG per
form factor, from its layout. The wireframe is a sketch of structure, not a
design: each kind has one look, region names are printed in small monospace
so you can find them in the YAML, a proposed region is dashed, and a
`requires` shows a lock with its name. `starboard render` draws one screen
on demand.

When `starboard.yaml` links an Airframe design system, the apps and
`starboard render --theme` can draw the same shapes in its colours, type,
spacing and radii. The structure is still all the wireframe shows. See
[Theming wireframes with a design system](../../guides/design-systems/).

The same region name in two layouts means the same region. A tab bar on the
phone and a sidebar on the web can both be `tabs`, so a flow that says
`@trip.timeline#tabs` is right on both. See
[Desktop and web layouts](../../guides/desktop-and-web/).
