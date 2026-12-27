---
title: "starboard.yaml"
description: "Every setting in a project's starboard.yaml - platforms, form factors, vocabularies, areas, the extended base and lint severities."
---

# starboard.yaml

`starboard.yaml` sits at the project root and configures the project. Its
JSON Schema is `https://starboard.uijig.com/schema/v1/config.json` (see
[JSON Schemas](../schemas/)), and a problem with it is reported as
[config-invalid](../../rules/config-invalid/).

A complete example, from `examples/travel-app`:

```yaml
version: 1
platforms:
  ios:
    formFactors: [phone]
    roots: [src/ios/Screens]
    screenFiles: ["**/*View.swift"]
  android:
    formFactors: [phone]
    roots: [src/android]
    screenFiles: ["*Screen.kt"]
  web:
    formFactors: [web-narrow, web-wide]
    roots: [src/web/routes]
    screenFiles: ["**/+page.svelte"]
vocabularies:
  requires:
    file: capabilities.json
    select: .capabilities[].name
areas: [auth, home, trip, activity, sharing, settings]
```

## Top-level keys

| Key | Required | Value |
| --- | --- | --- |
| `version` | yes | `1`, the format version this Starboard reads. |
| `content` | no | The content root, relative to the project root. Default `docs/flows`. |
| `platforms` | no | The platforms, keyed by name. See [platforms](#platforms). |
| `formFactors` | no | Changes to the built-in form factors, and new ones. See [formFactors](#formfactors). |
| `vocabularies` | no | Lists, kept elsewhere in the project, that a registry field's values must come from. See [vocabularies](#vocabularies). |
| `areas` | no | The product areas, in the order generated pages list them. Each screen's `area` must be one ([unknown-area](../../rules/unknown-area/)). |
| `design` | no | An Airframe design system whose built tokens style the wireframes. See [design](#design). |
| `penpot` | no | Instance origin for Penpot-managed comp sources. See [penpot](#penpot). |
| `capture` | no | How `starboard capture` gets screenshots of the running app. See [capture](#capture). |
| `storybook` | no | Local Storybook source globs and an optional preview URL. See [storybook](#storybook). |
| `extends` | no | A pinned base whose widgets the screens can use. See [extends](#extends). |
| `lint` | no | Quality rule severities and limits. See [lint](#lint). |

Keys are written in this order; `starboard fmt` puts them back in it.

## platforms

Each key is a platform name: lowercase letters, digits and hyphens,
starting with a letter. Each value may be empty (`cli: {}`) or set:

| Key | Value |
| --- | --- |
| `formFactors` | The form factors this platform's screens are drawn at. Each must be built in or defined under `formFactors` ([unknown-form-factor](../../rules/unknown-form-factor/)). |
| `roots` | Directories, relative to the project root, that hold this platform's screen code. Each must exist ([file-missing](../../rules/file-missing/)). |
| `screenFiles` | Patterns, matched relative to each root, for the files that are screens. |

`screenFiles` patterns use doublestar syntax: `**` matches any number of
directories, `*` matches within one name, and `{a,b}` matches either.
`**/*View.swift` matches every `View.swift` file under the root;
`*Screen.kt` only those directly in it. With `roots` and `screenFiles`,
every matching file must be claimed by a screen or listed under `unmapped`
([unregistered-screen-file](../../rules/unregistered-screen-file/)).

The order of the platforms is the order Starboard lists them in, and a
screen's first platform's first form factor is the one `starboard render`
draws by default.

## formFactors

Each key is a form factor name, and its value sets both `width` and
`height`, positive integers in points:

```yaml
formFactors:
  phone:
    width: 393
    height: 852
```

The built-in form factors are `phone` (390 × 844), `tablet` (820 × 1180),
`desktop` (1280 × 800), `web-narrow` (390 × 844) and `web-wide`
(1440 × 900). A key that names one of them changes its size; any other key
adds a form factor.

## vocabularies

A vocabulary checks a registry field's values against a list the project
already keeps, such as a generated list of permissions. Today the only
field it can check is `requires`
([vocabulary-unknown](../../rules/vocabulary-unknown/)).

| Key | Value |
| --- | --- |
| `file` | A `.json`, `.yaml` or `.yml` file, relative to the project root. |
| `select` | Which values in the file are allowed. |

`select` is a chain of `.key` field accesses and `[]` array iterations,
and nothing else. With the travel app's `capabilities.json`:

```json
{
  "capabilities": [
    { "name": "viewTrip", "about": "See the trip's days, places and people." },
    { "name": "editLogistics", "about": "Add, change and remove activities and tasks." }
  ]
}
```

`.capabilities[].name` selects `viewTrip` and `editLogistics`. Every value
the selector reaches must be a string. A vocabulary that cannot be used is
reported as [vocabulary-source-invalid](../../rules/vocabulary-source-invalid/).

## design

Links an [Airframe](https://airframe.uijig.com/) design system, so
wireframes can take their colours, type, spacing and radii from its built
token values. The shapes of the wireframe do not change. Starboard reads the
design system's built JSON contract; it never runs Airframe.

```yaml
design:
  path: brand
  tokens:
    accent: brand-accent
```

| Key | Value |
| --- | --- |
| `path` | Required. The Airframe project folder, relative to the project root: the one holding `airframe.yaml`. It must stay inside the project. |
| `contract` | The built token file, relative to `path`. Without it, Starboard reads `airframe.yaml` and takes the first platform, in file order, that emits `json`: its `out.json` if set, otherwise `<content>/generated/json/tokens.json`. |
| `tokens` | Which token each role reads, keyed by role. A role not named reads its default token. A key that is not one of the roles below is a [config-invalid](../../rules/config-invalid/) error. |
| `transitions` | The `transition` token a link plays by default, keyed by the presentation of the screen it leads to (`root`, `push`, `tab`, `sheet`, `dialog`, `window` or `route`), such as `{sheet: sheet-enter, push: push-in}`. A link that names its own `transition` plays that. Each must be a transition token of the contract ([transition-token-missing](../../rules/transition-token-missing/)); Airframe writes them from v0.27.0. |

The roles, and the token each reads by default:

| Role | Token type | Default token | Drives |
| --- | --- | --- | --- |
| `surface` | color | `surface` | Frame and panel background, cards and fields. |
| `text` | color | `ink` | Label text, and the derived name text and fills. |
| `border` | color | `border` | Strokes. |
| `accent` | color | `accent` | Primary actions, action outlines, the chrome's tint, the current tab, and the highlight outline and badge. |
| `spacing` | dimension | `gap-sm` | Gaps, and the derived padding. |
| `radius` | dimension | `radius-sm` | Region corners, and the derived dialog corners. |
| `font` | fontFamily | `font-sans` | Label and name type. |
| `text-size` | dimension | `text-sm` | Label size, and the derived name size and caption. |

A role whose token you name under `tokens` but the contract lacks is a
finding. A role left at its default whose token is absent keeps the neutral
wireframe value. Colours may be `oklch` or `srgb`; dimensions are `px` or
`rem` (16 px each). A value of any other kind or unit leaves its role
neutral.

## penpot

The `penpot` section sets `baseUrl`, the instance origin for Penpot-managed comp sources. Omit this section to use
`https://design.penpot.app`. A self-hosted instance uses its HTTPS origin,
with optional port. Local development permits an explicit loopback HTTP origin.
Paths, query parameters and credentials are invalid.

```yaml
penpot:
  baseUrl: http://127.0.0.1:9287
```

## capture

How [`starboard capture`](../cli/#starboard-capture) gets a screenshot of
each shipped screen. Starboard writes a plan and runs `command` to follow
it; the command starts the app with demo data and screenshots each planned
screen however suits the platform.

```yaml
capture:
  command: node scripts/capture.mjs
  dir: .starboard/captures
  appearance: light
```

| Key | Value |
| --- | --- |
| `command` | Required. A shell command, run in the project root, that writes one PNG per shot of the plan. |
| `dir` | Where the plan and the captures go, relative to the project root. Default `.starboard/captures`. Add it to `.gitignore`: frames worth keeping are recorded as Gantry evidence. |
| `appearance` | The appearance the captures are taken in, recorded on each Gantry frame. Default `light`. |

## storybook

A Storybook project can supply the stories that implement the authored widget
and region references.

```yaml
storybook:
  stories: ["src/**/*.stories.tsx", "widgets/**/*.stories.ts"]
  url: https://design.example.com/storybook/
```

The `stories` list contains project-relative doublestar globs. At least one
glob is required when this section is present. The optional `url` is an
absolute HTTP or HTTPS Storybook manager base with no credentials, query or
fragment. When configured, `starboard generate` links authored and inherited
story IDs from the screen catalog and the optional widget story catalog.

## extends

Pins a base: a folder, in another repository or this one, whose
`screens.yaml` holds widgets this project's screens place as instances,
such as a header or a tab bar several apps share. The base's top-level
`widgets` become this project's base widgets: read-only, and used like the
project's own. See the [extends guide](../../guides/extends/).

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

| Key | Value |
| --- | --- |
| `name` | Required. The base's name: lowercase letters, digits and hyphens, starting with a letter. Its vendored copy is `.starboard/base/<name>/`. |
| `repo` | Required. The base's git repository: a URL or path git can clone, a path relative to this project, or `.` for this project's own repository. |
| `commit` | Required. The full 40-character commit the base is read at. `starboard extends update` moves it. |
| `path` | The base's folder in its repository, the one holding its `screens.yaml`, relative to the repository's root. Default: the root. |
| `overrides` | The base widgets this project redefines on purpose, each with a `widget` and a `reason`. |

Each entry of `overrides`:

| Key | Value |
| --- | --- |
| `widget` | Required. The ID of a base widget that `screens.yaml` defines again. |
| `reason` | Required. Why the project's own widget replaces the base's, in a sentence. |

A widget under `widgets` with the ID of a base widget is a
[widget-base-collision](../../rules/widget-base-collision/) error unless
`overrides` names it; the project's widget is used either way. A block
Starboard cannot use is [extends-invalid](../../rules/extends-invalid/).

The `starboard` CLI reads the base from git
([extends-unavailable](../../rules/extends-unavailable/)). The web, desktop
and VS Code apps cannot, so they read the copy `starboard extends vendor`
writes to `.starboard/base/<name>/`, checked against the digest in
`starboard.lock.json`
([extends-unsupported](../../rules/extends-unsupported/),
[extends-vendor-stale](../../rules/extends-vendor-stale/)). Nothing in
`.starboard/` is ever the project's own: `content` cannot be there, and
`screenFiles` never match there.

## lint

```yaml
lint:
  rules:
    orphan-screen: off
    missing-purpose: error
  limits:
    label-too-long: 32
```

`rules` sets the severity of a quality rule to `error`, `warn` or `off`.
The quality rules are `deep-nesting`, `design-missing`,
`design-token-invalid`, `design-token-missing`, `duplicate-edge`,
`edge-parity`, `extends-local`, `flow-format-old`, `flow-ref-not-in-diagram`,
`label-too-long`, `missing-purpose`, `orphan-screen`, `step-without-ref` and `unreachable-screen`; each one's
page gives its default. Correctness rules are always errors, and naming one
here is a `config-invalid` error.

`limits` sets the two rules' thresholds, as positive integers:

| Limit | Default | Meaning |
| --- | --- | --- |
| `label-too-long` | 40 | The longest a region or navigation item `label` may be, in characters. |
| `deep-nesting` | 5 | The deepest a layout may nest regions. |

## areas

```yaml
areas: [auth, home, trip, activity, sharing, settings]
```

Each area is one line of text, listed once. The generated catalog and app
map group screens by area in this order.
