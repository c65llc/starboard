---
title: "Theming wireframes with a design system"
description: "Link an Airframe design system in starboard.yaml so wireframes use its colours, type, spacing and radii, switch its modes in the apps, render themed SVG from the CLI, and fix the three design lint rules."
---

# Theming wireframes with a design system

A wireframe is a grey-box sketch of structure. If your team keeps its design
tokens in an [Airframe](https://airframe.uijig.com/) project, you can
link it, and Starboard draws the wireframes in those tokens: your colours,
type, spacing and corner radii, in light or dark, at any density.

Starboard reads Airframe's built output and never runs it. You run
`airframe build` yourself and commit the JSON it writes. Starboard never
writes into the design system's folder.

## Link a design system

The design system folder must live inside the project folder. Add a
`design` block to `starboard.yaml`:

```yaml
design:
  path: design
  tokens:
    accent: brand-accent
```

`path` is required. It is the Airframe project folder, the one holding
`airframe.yaml`. Two keys are optional:

- `contract` names the built token file, relative to `path`. Without it,
  Starboard reads `airframe.yaml` and takes the first platform that emits
  `json`. It uses that platform's `out.json` if set, otherwise
  `<content>/generated/json/tokens.json`. `content` defaults to
  `design-system`.
- `tokens` says which token each role reads.

The full key reference is in [`starboard.yaml`](../../reference/starboard-yaml/#design).

### Roles

Airframe lets you name tokens anything, so Starboard asks for eight roles
and gives each a default token name:

| Role | Default token | Drives |
| --- | --- | --- |
| `surface` | `surface` | Frame and panel background, cards and fields. |
| `text` | `ink` | Label text, and the derived name text and fills. |
| `border` | `border` | Strokes. |
| `accent` | `accent` | Primary actions, action outlines, the chrome's tint, the current tab, and the highlight outline and badge. |
| `spacing` | `gap-sm` | Gaps, and the derived padding. |
| `radius` | `radius-sm` | Region corners, and the derived dialog corners. |
| `font` | `font-sans` | Label and name type. |
| `text-size` | `text-sm` | Label size, and the derived name size and caption. |

If your tokens use other names, map them under `tokens`. A key that is not
one of these roles is a [config-invalid](../../rules/config-invalid/) error.
A role you leave at its default, whose token the contract lacks, keeps the
neutral look. A role you map by name, whose token is missing, is a finding.

## What changes and what never does

A theme changes colours, fonts, font sizes, gaps, padding and region radii.
Some values are worked out from the roles: region fills mix the surface
toward the text colour, name text is the text colour at 70% opacity, and
padding is half the spacing. The dialog radius is three times the radius
token, capped at 32.

A theme also draws the finishes a grey box leaves out, so a themed
wireframe reads as your product rather than a sketch of it:

- a `primary-action` is filled with the accent, its label in the surface
  colour, or the text colour, or black or white, whichever first clears
  4.5:1 on it;
- an `action` is outlined in the accent on the surface, its label in the
  accent when that clears 4.5:1 on the surface, else in the text colour;
- the chrome (`bar`, `tabs` and `nav`) is tinted 12% from the surface
  toward the accent, and the `tabs` or `nav` entry whose `to` is the screen
  drawn is the current one: tinted 20%, outlined in the accent, in
  semibold;
- `card` and `field` sit on the surface, and `media` and `map` are the
  surface 35% toward the border;
- `text` and `header` have no box (a proposed one keeps its dashed
  outline), and a header is semibold;
- action and primary-action labels are centred when the region name and
  capability leave room.

Without an `accent` role, actions and the chrome keep the neutral look in
the theme's colours.

Some things stay neutral, so a wireframe still shows its structure:

- stroke widths, including the frame's outline (its colour follows the
  `border` role);
- the scrim behind dialogs;
- the badge's size (its fill follows the `accent` role; its number is the
  `surface` role, or, when that is under 4.5:1 against the accent, the
  `text` role, or else black or white, so the number stays readable);
- the monospace font for region names;
- the frame's corner radius, which depends only on the form factor.

Region kinds, nesting, order and the form factor outline never change.
Fixed heights that carry a caption grow with the theme's caption and
padding, so a larger text size does not clip.

## Style one region

A role maps one token for the whole project. To paint one region, and
everything inside it, in other tokens, give it a `style` in `screens.yaml`:

```yaml
- region: plan
  kind: section
  style: {surface: surface-raised, border: accent}
  children:
    - {region: price, kind: text, label: Price / month, style: {text: accent}}
```

Its keys are the roles that paint: `surface`, `text`, `border`, `accent`,
`radius` and `font`. A style never changes a region's size, so `spacing`
and `text-size` are not among them. Put the style in a
[widget](../../reference/screens-yaml/#widgets) to compose tokens into a
part you reuse on many screens. A token the contract lacks is
[style-token-missing](../../rules/style-token-missing/). The neutral
wireframe ignores styles. See [Style](../../reference/screens-yaml/#style).

## The switcher

When a design is linked and usable, the web app, the desktop app and the VS
Code panel show a "Wireframe theme" fieldset. It has one select for each mode
axis in the contract, such as appearance and density, and a Neutral
checkbox.

- The thumbnails, the canvas, the gallery, the screen pages, the
  reference previews and the flow walkthrough storyboard follow the choice.
- The app remembers it for each viewer and each design path.
- If the design is not ok, for example the contract is missing, the
  switcher is hidden and the wireframes draw neutral.
- The canvas outline and its selected and focused indicators are drawn in
  two tones (an inner ring and a halo), picked from one of two sets of ink
  colours to stay at least 3:1 against the themed surface. Selected sits at offset 0 and focused at offset 2px, so the two
  differ in shape and not only in colour.
- The desktop app watches the contract file, even inside a folder it
  otherwise skips, so rebuilding Airframe updates the wireframes.

## Render from the command line

These run in `examples/desktop-notes`, which links a small design system.

<!-- verified: examples/desktop-notes -->
```bash
starboard render --theme library.main -o library.svg
```

<!-- output -->
```text
wrote library.svg
```

<!-- verified: examples/desktop-notes -->
```bash
starboard render --mode appearance=dark library.main -o library-dark.svg
```

<!-- output -->
```text
wrote library-dark.svg
```

`--theme` draws at the contract's base modes. `--mode AXIS=VALUE` sets one
axis, can be repeated, and implies `--theme`. An axis you do not name takes
its base. An unknown axis or value, or a contract that is linked but cannot
be used, exits with status 2. Every colour in the SVG is written as
`#RRGGBB`, or `#RRGGBBAA` for a translucent one, so any viewer opens it. See [`starboard render`](../../reference/cli/#starboard-render).

`starboard generate` does not take `--theme`. The wireframes it writes stay
neutral, so generated files do not change when the design system does.

The apps fall back to the base mode when a saved choice no longer exists in
the contract.

## Lint rules

Three rules check the link. All default to `error`, and a project can lower
them under `lint.rules`.

| Rule | Reports |
| --- | --- |
| [design-missing](../../rules/design-missing/) | `airframe.yaml` or the contract is missing, no platform emits JSON, the JSON is invalid, or its `version` is not 1. |
| [design-token-missing](../../rules/design-token-missing/) | A token you mapped under `tokens` is not in the contract. |
| [design-token-invalid](../../rules/design-token-invalid/) | A token has the wrong type, an unsupported unit, or an unsupported colour space. A default token of the wrong type is reported too. |

A `design.path` that does not exist is reported by
[file-missing](../../rules/file-missing/) only, and one outside the project
by [path-invalid](../../rules/path-invalid/).

## An example

[`examples/desktop-notes`](https://github.com/c65llc/starboard/tree/main/examples/desktop-notes)
links a small committed contract with one `appearance` axis. Its `design/`
folder holds `airframe.yaml` and the built `tokens.json`. The render
commands above run against it.
