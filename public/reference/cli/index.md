---
title: "CLI"
description: "Every starboard command and flag, its output and its exit status."
---

# CLI

`starboard` works on the project that holds the working directory: it looks
for `starboard.yaml` there, then in each parent directory. Every example on
this page runs, as written, in Starboard's tests: the commands that need a
project against a copy of `examples/travel-app`, and `init` in an empty
directory.

## Usage

<!-- verified: empty -->
```bash
starboard --help
```

<!-- output -->
```text
Usage: starboard [--dir D] <command> [flags]

Commands:
  init [--platform P]...                                                                                           Write a new project: starboard.yaml, docs/flows and .gitattributes lines.
  fmt [--check]                                                                                                    Rewrite the project's files in canonical form, listing each one.
  lint [--json] [--fix] [--strict]                                                                                 Check the project and report its errors and warnings.
  rules [--json]                                                                                                   List every lint rule: its ID, kind, default severity and summary.
  generate [--check]                                                                                               Write <content>/generated: the app map, the screen catalog, the flows' pictures and the wireframes.
  render [--form-factor F] [--state S] [-o FILE] [--theme] [--mode AXIS=VALUE]... [--widget] <id>                  Print one screen's, or with --widget one widget's, wireframe SVG.
  capture [--platform P]... [--pass N] [--no-run] [--gantry PATH] [--comps] [--local-comps-only] [<screen-id>...]  Screenshot every shipped screen with capture.command; record them as Gantry frames.
  comps pull [--screen ID]... [--json]                                                                             Pull original Figma PNGs and record their file versions without overwriting newer edits.
  comps check [--screen ID]... [--json]                                                                            Check recorded Figma file versions without rendering or changing files.
  widget link [--dry-run] <widget-id>                                                                              Point a widget's style picks at the tokens airframe widget declare made for it.
  extends fetch                                                                                                    Fetch the base's repository at the pinned commit into the cache.
  extends status                                                                                                   Print the pin, the cache and the state of the vendored copy.
  extends vendor                                                                                                   Copy the base at the pin into .starboard/base/<name>/ for the web, desktop and VS Code apps.
  extends update [--to R] [--dry-run]                                                                              Move the pin to another commit and report what changes in the base's widgets.
  migrate flows [--check]                                                                                          Rewrite flows with a Mermaid diagram and a Steps heading as sections, listing each file.
  schema <config|scene|screens>                                                                                    Print a JSON Schema: project config, design scene or screens.
  mcp [--read-only]                                                                                                Serve the project to coding agents over MCP on stdin and stdout.
  skills install [--agent A]... [--dry-run]                                                                        Install the skills for each agent the project uses, or each --agent.
  skills list                                                                                                      List the skills this release carries.
  skills hooks <agent|pre-commit>                                                                                  Print configuration that runs fmt and lint after edits; edits nothing.
  skills mcp [--read-only] <agent>                                                                                 Print MCP client configuration that starts starboard mcp; edits nothing.
  version                                                                                                          Print starboard's version.
  export scene [--screen ID] [--form-factor F] [--out DIR] [--theme] [--mode AXIS=VALUE]...                        Print screen/form-factor and shared widget scenes as a JSON array.

Flags:
  --exact-root  require a project in the selected directory; never search parents
  --dir D       work in directory D (default: the working directory)

Exit status: 0 clean, 1 findings, 2 usage error or no project.
```

`starboard <command> --help` prints one command's usage and flags. Flags
may come before or after a command's arguments.

## Global flags

| Flag | Meaning |
| --- | --- |
| `--exact-root` | Require a regular starboard.yaml in the selected directory; never discover a parent project. Native app commands use this flag. |
| `--dir D` | Work in directory D instead of the working directory. It comes before the command. |

<!-- verified: examples/travel-app in app -->
```bash
starboard --dir app lint
```

`--dir` changes where the project is looked for, not how paths you type are
read: `render -o` is still relative to the working directory.

## Exit status

| Status | Meaning |
| --- | --- |
| `0` | The command succeeded, with nothing to report. |
| `1` | Findings: `lint` found errors (or warnings, with `--strict`); `fmt --check` or `generate --check` would change files; `fmt` or `generate` found errors in the project; or `fmt` could not format a file. |
| `2` | A usage error, no `starboard.yaml` in the directory or any parent, or a command that could not run. |

## `starboard init`

```text
starboard [--dir D] init [--platform P]...
```

Writes a new project in the directory: `starboard.yaml`,
`docs/flows/README.md`, `docs/flows/screens.yaml` with one example screen,
`docs/flows/flows/example.md`, the generated pages, and lines in
`.gitattributes` that keep the files' line endings the same on every
operating system and keep the comps under `docs/flows/comps/` binary. It lists every file it writes. It refuses, changing
nothing, if any of the files it would write already exists.

| Flag | Meaning |
| --- | --- |
| `--platform P` | Add platform P; ios, android and web get suggested settings. Repeat it for each platform. |

<!-- verified: empty -->
```bash
starboard init --platform macos --platform web
```

<!-- verified-contents: empty starboard.yaml -->
```yaml
version: 1
platforms:
  macos: {}
  web:
    formFactors: [web-narrow, web-wide]
    screenFiles: ['**/*.{tsx,svelte,vue}']
areas: [home]
```

A platform other than `ios`, `android` and `web` starts with no settings;
add its `formFactors`, `roots` and `screenFiles` yourself. See
[Your first project](../../getting-started/first-project/).

## `starboard fmt`

```text
starboard [--dir D] fmt [--check]
```

Rewrites `starboard.yaml`, `screens.yaml` and every flow file in canonical
form, and lists each file it changed. Canonical form fixes key order,
indentation and the order of screens; it keeps comments. Formatting a
formatted file changes nothing, and a file whose only difference is CRLF
line endings counts as formatted.

Errors in the project are printed to stderr and make `fmt` exit 1, but every
file that can be formatted still is. A file `fmt` cannot format safely is
reported as `cannot format <path>: <reason>`.

| Flag | Meaning |
| --- | --- |
| `--check` | List the files fmt would change, change nothing, and exit 1 if any. |

<!-- verified: examples/travel-app -->
```bash
starboard fmt
starboard fmt --check
```

## `starboard lint`

```text
starboard [--dir D] lint [--json] [--fix] [--strict]
```

Checks the project and prints each finding, then a count. Correctness
findings are always errors; quality findings are warnings unless
`starboard.yaml` sets their severity. `lint` exits 1 when there is an error.
It includes the checks `fmt --check` and `generate --check` make, as the
rules [not-formatted](../../rules/not-formatted/) and
[generated-stale](../../rules/generated-stale/).

| Flag | Meaning |
| --- | --- |
| `--json` | Print the findings as a versioned JSON report. See [JSON output](../json-output/). |
| `--fix` | First format the sources and regenerate `<content>/generated`, listing each file, then lint. A project with errors that stop it loading is not fixed. With `--json`, the list goes to stderr. |
| `--strict` | Exit 1 on warnings as well as errors. |

<!-- verified: examples/travel-app -->
```bash
starboard lint
starboard lint --strict
starboard lint --fix
starboard lint --json
```

A finding reads `<file>:<line>: <severity> <rule>: <message>`, with the
line left out when there is none. Each rule has a page at
`https://starboard.uijig.com/rules/<rule>/`; [JSON output](../json-output/#rules)
lists them all.

## `starboard rules`

```text
starboard [--dir D] rules [--json]
```

Lists every lint rule: its ID, whether it is a correctness or a quality
rule, its default severity and a one-sentence summary. It needs no project.

| Flag | Meaning |
| --- | --- |
| `--json` | Print the rules as a versioned JSON report, each with its documentation page. |

<!-- verified: empty -->
```bash
starboard rules
starboard rules --json
```

## `starboard generate`

```text
starboard [--dir D] generate [--check]
```

Writes `<content>/generated/`: `app-map.md`, `screens.md`, one wireframe
per screen per form factor under `wireframes/`, and `flows.md` with a picture
of each flow, kept under `flows/`. With a configured Storybook preview URL, it also generates `widgets.md` when widgets have linked stories. It writes only files whose
content changes, prints `wrote <path>` for each, and removes, printing
`removed <path>`, an owned generated file it no longer needs, such as a deleted screen's
wireframe or a previously generated widget story catalog. It never touches other files under `generated/`. A project with
errors that stop it loading is refused, with exit status 1.

| Flag | Meaning |
| --- | --- |
| `--check` | List what generate would write or remove, change nothing, and exit 1 if anything. |

<!-- verified: examples/travel-app -->
```bash
starboard generate
starboard generate --check
```

`--check` prints `would write <path>` and `would remove <path>`.

## `starboard render`

```text
starboard [--dir D] render [--form-factor F] [--state S] [-o FILE] [--theme] [--mode AXIS=VALUE]... [--widget] <id>
```

Prints one screen's wireframe as SVG, the same bytes `generate` writes for
it. It is for trying out a layout without regenerating everything. With
`--widget`, the ID is a widget's, and it prints that widget drawn on its
own, as the web app's library shows it.

| Flag | Meaning |
| --- | --- |
| `--form-factor F` | Draw form factor F (default: the screen's first). Any configured form factor works, not only the screen's own. |
| `--state S` | Draw the screen in its [state](../screens-yaml/#screen-states) S: only the regions whose `in` names it, or that have no `in` (default: the screen's first state). S must be one the screen declares. |
| `-o FILE` | Write the SVG to FILE, an .svg path relative to the working directory or absolute, instead of stdout. |
| `--theme` | Draw in the linked design system's token values, at the contract's base modes. |
| `--mode AXIS=VALUE` | Draw in the design system's tokens with mode axis AXIS set to VALUE, such as `--mode appearance=dark`. Repeat it for more axes; an axis it does not name takes its base. It implies `--theme`. |
| `--widget` | The ID is a widget's (a key under `widgets:` in `screens.yaml`): draw that widget on its own, 360 pixels wide and as tall as its root region needs, with no device frame. An instance inside it is drawn expanded, as on a screen. `--theme` and `--mode` work as for a screen; `--form-factor` is a usage error. |

<!-- verified: examples/travel-app -->
```bash
starboard render trip.timeline --form-factor web-wide -o timeline.svg
```

<!-- output -->
```text
wrote timeline.svg
```

`-o` must end in `.svg`, so it can never overwrite a source file, and it
writes the file whole or not at all. An unknown screen, widget or form
factor is a usage error, exit 2.

Without `--theme` or `--mode` the wireframe is the neutral grey-box one, even
when `starboard.yaml` links a design system, and `generate` always writes the
neutral wireframes. A themed wireframe uses the design system's colours, font,
font size, spacing and corner radius, with every colour written as `#RRGGBB`,
or `#RRGGBBAA` for a translucent one, so any viewer opens it. `--theme` or `--mode` with no `design:` in
`starboard.yaml` is a usage error ("no design system linked"), exit 2, and so
is a `--mode` that names an axis or a value the contract does not have; the
message lists the valid ones. A `--mode` that is not `AXIS=VALUE` is also a
usage error.

## `starboard export scene`

```text
starboard [--dir D] export scene [--screen ID] [--form-factor F] [--out DIR] [--theme] [--mode AXIS=VALUE]...
```

| Flag | Meaning |
| --- | --- |
| `--screen ID` | Export this screen, plus shared widgets; default: all screens. |
| `--form-factor F` | Use configured factor F for every selected screen; default: each screen's declared factors. |
| `--out DIR` | Write one JSON per scene into existing DIR instead of printing the array. |
| `--theme` | Export resolved values and token provenance from the linked design system, using its base modes. |
| `--mode AXIS=VALUE` | Override a design mode; repeat for more axes. Implies `--theme`. |

Without `--out`, prints a deterministic array of design scenes, ordered
by screen ID and form factor, then widget ID. Widget instances retain references;
shared widgets are included even when one screen is selected. See
[Design scene JSON](../design-scene/) for the versioned document schema.

The default palette stays neutral even when a design system is linked. With
`--theme` or `--mode`, both screens and shared widgets use the same resolved
modes and preserve token names alongside values. As with `render`, a missing or
unusable design contract, malformed mode, unknown axis or unknown value is an
error before any destination write. Omitted axes use their contract defaults.

With `--out`, create the destination first. Each file has a screen/widget prefix,
a SHA-256 identity and `.json` suffix; source IDs never become unchecked path
segments. Paths you type are relative to the working directory, independent of
`--dir`. Files are atomically replaced inside DIR after all scenes are computed.
Other files and stale exports are retained; I/O failure may leave a partial set.

<!-- verified: examples/travel-app -->
```bash
starboard export scene --screen trip.timeline --form-factor phone
```

## `starboard capture`

```text
starboard [--dir D] capture [--platform P]... [--pass N] [--no-run] [--gantry PATH] [--comps] [--local-comps-only] [<screen-id>...]
```

Takes a screenshot of every shipped screen, on each of its platforms, at
each form factor that platform configures, so the build can be compared with
its [comp](../../concepts/screens-and-regions/#comps). Starboard does not
start the app or drive a browser: it writes a plan, runs the project's
`capture.command` ([starboard.yaml](../starboard-yaml/#capture)) to follow
it, and checks that every planned PNG was written. It deletes the planned
PNGs before running the command, so a shot left over from an earlier run
never passes for this one. A project whose files do not load cleanly is
refused before anything runs. With screen IDs it plans only those screens,
and with `--platform` only those platforms, so a project whose platforms
are captured by different tools (a browser for the web, a simulator for
iOS) runs `capture` once per platform, each with its own command.

| Flag | Meaning |
| --- | --- |
| `--platform P` | Plan only platform P's shots; repeat for more. A platform `starboard.yaml` does not configure is a usage error. |
| `--pass N` | Record each capture as a [Gantry](https://gantry.uijig.com/) evidence frame of pass N, through `gantry evidence add`, labelled `<N>-<platform>-<screen>-<form-factor>`. N is the pass's ID (`001`), not its folder (`001-release`); the pass is checked with `gantry evidence ls` before anything is captured. |
| `--no-run` | Do not run `capture.command`: write the plan, then check and record the captures already in the folder. Works without a `capture` section. |
| `--gantry PATH` | The `gantry` program to record frames with (default: `gantry` on `PATH`). |
| `--comps` | Make each capture its screen's comp: write it over the screen's PNG comp for that form factor, or, for a form factor with no comp (or a `comp: pending`), to `<content>/comps/<screen>.<form-factor>.png`, declared in `screens.yaml` (run `starboard generate` after). A comp that is not a PNG, or one comp for every form factor, is left alone and reported. Not with `--pass`. Comps are baselines: capture them in CI (`.github/workflows/comps.yml` here), never from a local run, whose pixels differ. |
| `--local-comps-only` | Imply `--comps`, but intentionally leave explicitly provider-owned factors for a later refresh. Missing or invalid screenshots, local comp ambiguities and paths aliasing any provider-managed PNG still fail. Not with `--pass`. This command does not contact design providers. |

The plan is `<capture.dir>/plan.json`. The command runs through the shell
(`sh -c`, or `cmd /C` on Windows) in the project root, with
`STARBOARD_CAPTURE_PLAN` set to the plan's absolute path and
`STARBOARD_CAPTURE_DIR` to the folder's. Its output goes to stderr. The plan
lists one shot per screenshot:

```json
{
  "version": 1,
  "dir": ".starboard/captures",
  "appearance": "light",
  "pass": "004",
  "shots": [
    {
      "screen": "trip.timeline",
      "title": "Timeline",
      "presentation": "tab",
      "platform": "web",
      "formFactor": "web-wide",
      "width": 1440,
      "height": 900,
      "file": ".starboard/captures/web/trip.timeline.web-wide.png",
      "label": "004-web-trip-timeline-web-wide"
    }
  ]
}
```

The command writes each shot's `file`, a PNG of the screen at `width` by
`height` points, from wherever it knows the screen lives: a route map for a
web app, a UI test for a native one. A shot it did not write, or wrote as
something other than a PNG, is reported on stderr and exits 1; so does a
frame Gantry refuses. A failing command, `--comps` with `--pass`, a missing `capture.command`
without `--no-run`, an unknown screen, or a `gantry` that cannot be
started is exit 2.

## `starboard comps pull`

```text
starboard [--dir D] comps pull [--screen ID]... [--json]
```

Pulls original PNG bytes for selected Figma-backed comps, then records the exact
remote file versions in their registry entries. Set `FIGMA_TOKEN` through the
process environment. Empty or legacy-only selections need no token and write
nothing. Requests batch by Figma file; shared references to one frame and PNG
path download once. Configured form-factor dimensions determine the minimum
export scale, and the actual PNG must meet those dimensions.

| Flag | Meaning |
| --- | --- |
| `--screen ID` | Pull only screen ID; repeat for more. Default: every Figma-backed comp. |
| `--json` | Print primary written paths, pulled count, reused target identities and warnings as JSON. |

The command snapshots loaded source files and selected PNGs before HTTP, and
refuses intervening changes before writing. It rejects physical aliases between
managed destinations or loaded sources, including a loaded source final symlink
that reads from a PNG destination, before constructing a provider. It writes
PNGs before registry versions. An I/O failure may leave completed primary files;
JSON reports their exact paths with exit 2. No rollback or operating-system lock
is implied; serialize project writers and reload files after a partial failure.

An ignored fingerprint cache at `.starboard/figma-comps.json` permits reuse only
when source identity, version, target dimensions and actual PNG digest match.
Cache read/write failures produce warnings and preserve successful primary writes.
Reports exclude source URLs, credentials, signed image references and image bytes.
Output-stream failure also exits 2 and preserves files already committed.

<!-- verified: examples/travel-app -->
```bash
starboard comps pull --json
```

<!-- output -->
```text
{"version":1,"pulled":0,"written":[],"reused":[],"warnings":[]}
```

## `starboard comps check`

```text
starboard [--dir D] comps check [--screen ID]... [--json]
```

Checks the recorded file versions of Figma-backed screen comps with one metadata
request per Figma file. Set `FIGMA_TOKEN` in the process environment for a nonempty
Figma selection. Empty or legacy-only selections need no token. Repeating a screen
selector does not repeat its metadata request. Unknown screens and invalid selected
source URLs, paths or dimensions fail before a provider is constructed.

| Flag | Meaning |
| --- | --- |
| `--screen ID` | Check only screen ID; repeat for more. Default: every Figma-backed comp. |
| `--json` | Print checked count and stale target identity, path and version fields as JSON. |

Exits 0 when current or empty, 1 for stale or unpulled metadata, and 2 for input,
authentication or provider failure. A rate-limit error includes the server's
Retry-After wait; the command does not retry automatically. The command reads no
PNG cache, renders or downloads no images, and writes no project files. Reports
exclude source URLs and credentials. Loading a project that extends a base may
still fetch that configured base before checking Figma metadata.

<!-- verified: examples/travel-app -->
```bash
starboard comps check --json
```

<!-- output -->
```text
{"checked":0,"stale":[]}
```

## `starboard widget link`

```text
starboard [--dir D] widget link [--dry-run] <widget-id>
```

Points a [widget](../screens-yaml/#widgets)'s style picks at the tokens
the linked design system declared for it. Run it after
`airframe widget declare <widget-id>` and `airframe build`: each region's
pick of a role becomes `<widget-id>-<region>-<role>` where the token
contract has that token for the widget, and the widget gets
`tokens: <widget-id>`. A list's item, which has no name, reads
`<list>-item-<role>`. Picks with no declared token, and the regions of other
widgets' instances, are left as they are. It lists each file written, then
what it did: `linked 2 picks of price-card` (with `and set tokens:
price-card` when it set that too), `would link …` under `--dry-run`, or
`price-card is already linked`.

Link changes picks; it never adds one. A token the design system declared
for the widget that no style pick of the widget's own regions reads once
linked (a region or role renamed or dropped since `airframe widget
declare`) is a warning on stderr naming the token: add the pick to the
region it is for, or declare the widget again. The exit status stays 0.

| Flag | Meaning |
| --- | --- |
| `--dry-run` | List the files link would write, and change nothing. |

A project with load errors, no linked design system, a contract that
cannot be read, an unknown widget or one the design system declared no
tokens for is exit 1, with the reason on stderr.

## `starboard extends fetch`

```text
starboard [--dir D] extends fetch
```

Fetches the repository of the base `starboard.yaml`
[extends](../starboard-yaml/#extends) into the cache, at the pinned
commit, so later commands can read it offline. It prints `fetched shell
<commit> into <cache>`, or that the commit is already cached. A base in
the project's own repository (`repo: .`) is read from its own objects and
needs no fetch. A fetch that fails prints the
[extends-unavailable](../../rules/extends-unavailable/) finding and is exit
1. A project with no `extends` block is exit 2.

The cache is `$STARBOARD_CACHE`, or `starboard/extends` in the user cache
folder (`~/.cache` on Linux). With `STARBOARD_OFFLINE` set, no command
fetches; a commit that is not cached is unavailable.
With `UIJIG_DENY_GIT=1` (what the desktop app sets when Git access is off
in Settings) no command runs git at all: fetching fails, saying so, and
`extends status` reports the cache as unknown.

## `starboard extends status`

```text
starboard [--dir D] extends status
```

Prints the base's `name`, `repo`, `commit` and `path`, then the cache
folder and whether it holds the pin (`cached: yes`), the working tree
`STARBOARD_EXTENDS_DIR` names when set (`local:`), and the state of the
vendored copy (`vendored:`): `none`, `current`, or `stale`, as
[extends-vendor-stale](../../rules/extends-vendor-stale/) would report it.
It reads no network. A project with no `extends` block is exit 2.

## `starboard extends vendor`

```text
starboard [--dir D] extends vendor
```

Writes the base, as `starboard lint` reads it at the pin, into
`.starboard/base/<name>/`, removing any other file there, and writes
`starboard.lock.json`, which records the pin and the digest of the base's
files. Commit both: the web, desktop and VS Code apps read the base only
from this copy
([extends-unsupported](../../rules/extends-unsupported/)). It prints what
it wrote, or that the copy already holds the pin.

A base that does not load is exit 1, with its findings on stderr, and
nothing is written. With `STARBOARD_EXTENDS_DIR` set the copy would not be
the pin's, so vendor refuses it with exit 2.

## `starboard extends update`

```text
starboard [--dir D] extends update [--to R] [--dry-run]
```

Moves the pin to another commit of the base's repository: `--to` names a
commit, branch or tag, and is the repository's `HEAD` by default. Update
loads the project over the base at the new commit and lists the base's
widgets added, removed and changed, with, for each one removed that the
project uses, how many instances will be
[widget-unknown](../../rules/widget-unknown/). Then it rewrites
`extends.commit` in `starboard.yaml`, keeping the rest of the file as it
is, and, when the project has a vendored copy, vendors the new pin.

| Flag | Meaning |
| --- | --- |
| `--to R` | The commit, branch or tag to pin. Default: the repository's `HEAD`. |
| `--dry-run` | Print the report and the new pin, and write nothing. |

A ref that does not resolve, or `STARBOARD_EXTENDS_DIR` set, is exit 2. A
base that does not load at the new commit is exit 1, with its findings on
stderr, and the pin is unchanged.

## `starboard migrate flows`

```text
starboard [--dir D] migrate flows [--check]
```

Rewrites every flow in the older format, with a Mermaid diagram and a
`Steps` heading, as [sections](../flow-files/#sections), and prints each
file it wrote. Text around the steps that is not a step moves to the end of
the description. A flow it cannot convert whole is left as it is and
reported on stderr, and the command exits 1; the others are still
converted. Run it once after upgrading, then read the diff.

| Flag | Meaning |
| --- | --- |
| `--check` | List the flows that would be rewritten, change nothing, and exit 1 if there are any. |

## `starboard schema`

```text
starboard [--dir D] schema <config|scene|screens>
```

Prints the JSON Schema for `starboard.yaml` (`config`) or `screens.yaml`
(`screens`), or the resolved design scene (`scene`). It needs no project. See [JSON Schemas](../schemas/).

<!-- verified: empty -->
```bash
starboard schema config
starboard schema scene
starboard schema screens
```

## `starboard mcp`

```text
starboard [--dir D] mcp [--read-only]
```

Serves the project to a coding agent over the
[Model Context Protocol](https://modelcontextprotocol.io): JSON-RPC
messages, one per line, on stdin and stdout. The agent's MCP client starts
it; you do not run it by hand. Its tools query screens and flows, follow
references, lint, render wireframes and make formatted edits; the
[MCP server reference](../mcp/) lists them. It exits 0 when stdin closes.

| Flag | Meaning |
| --- | --- |
| `--read-only` | Leave out the tools that write files: `starboard_screen_set`, `starboard_widget_set`, `starboard_widget_link`, `starboard_flow_set` and `starboard_generate`. |

Stdout carries only the protocol. Stderr gets one line naming the project,
then one line per tool call, with its outcome.

<!-- verified: examples/travel-app -->
```bash
starboard mcp --read-only
```

## `starboard skills install`

```text
starboard [--dir D] skills install [--agent A]... [--dry-run]
```

Installs Starboard's agent skills for each coding agent the project already
uses, or for each `--agent`. Without `--agent`, it detects the agents from
files at the project root, such as `.claude/` or `AGENTS.md`, and stops if
it finds none. Files you have edited since Starboard installed them are
kept, and the new version is staged under `.starboard/pending/`.
[Working with coding agents](../../guides/agents/) covers the details.

| Flag | Meaning |
| --- | --- |
| `--agent A` | Install for agent A: claude-code, cursor, copilot, codex, gemini or aider. Repeat it for each agent. |
| `--dry-run` | List what install would write or stage, and change nothing. |

<!-- verified: examples/travel-app -->
```bash
starboard skills install --agent claude-code --dry-run
starboard skills install --agent claude-code
```

## `starboard skills list`

```text
starboard [--dir D] skills list
```

Lists the skills this release carries, with what each is for.

<!-- verified: empty -->
```bash
starboard skills list
```

<!-- output -->
```text
starboard            Use when reading or editing a project's Starboard reference (screens.yaml, flow files or starboard.yaml), so every edit stays formatted, lint-clean and in step with the generated pages.
starboard-adopt      Use when adding Starboard to an existing app, to bootstrap the screen registry and flows from the code area by area, keeping starboard lint passing at every commit.
starboard-implement  Use when building proposed Starboard screens, regions or flows on one named platform, to implement them in that platform's code and mark them shipped in the same change.
starboard-propose    Use when planning a new or changed screen, region or user flow, to express the change in the Starboard reference as proposed items for review before any platform code is written.
```

## `starboard skills hooks`

```text
starboard [--dir D] skills hooks <agent|pre-commit>
```

Prints configuration that runs `starboard fmt` and `starboard lint` after
edits, and edits no file: a Claude Code hook for `claude-code`, a git hook
script for `pre-commit`, and for `cursor`, `copilot`, `codex`, `gemini` and
`aider`, which have no edit hook, a paragraph for the agent's instructions
file. A note on where to put it goes to stderr.

<!-- verified: examples/travel-app -->
```bash
starboard skills hooks claude-code
starboard skills hooks pre-commit
starboard skills hooks codex
```

## `starboard skills mcp`

```text
starboard [--dir D] skills mcp [--read-only] <agent>
```

Prints the MCP client configuration that makes the agent start
`starboard mcp`, and edits no file: JSON for `claude-code` (`.mcp.json`),
`cursor` (`.cursor/mcp.json`), `copilot` (VS Code's `.vscode/mcp.json`) and
`gemini` (`.gemini/settings.json`), and TOML for `codex`
(`~/.codex/config.toml`). Aider has no MCP client, so `aider` is a usage
error. A note on where to put it goes to stderr. It needs no project.

| Flag | Meaning |
| --- | --- |
| `--read-only` | Configure the server with `--read-only`. |

<!-- verified: empty -->
```bash
starboard skills mcp claude-code
starboard skills mcp --read-only codex
```

## `starboard version`

```text
starboard [--dir D] version
```

Prints `starboard` and the version: the release's for a release binary,
the module's for `go install`, and `dev` for a build from a source checkout.

<!-- verified: empty -->
```bash
starboard version
```

## Internal commands

`starboard hook claude-code` is not in the usage: it is the command the
Claude Code hook that `starboard skills hooks claude-code` prints runs
after each edit. It reads the hook's input on stdin, and exits 2 with the
findings when the edited file breaks the reference, which Claude Code hands
back to the agent. See
[Working with coding agents](../../guides/agents/#claude-code).

### Refresh Figma comps in CI

The manual **Comps** workflow captures build-managed baselines and optionally
refreshes Figma-managed PNGs. Configure the repository's `FIGMA_TOKEN` Actions
secret with access to the referenced Figma files, then dispatch the workflow on
your feature branch. Its `screens` input accepts space-separated screen IDs;
empty selects every shipped screen. One pull batches the selected frames.
Without the secret, build capture continues and no Figma pull is attempted.

The token is available only to the pull step. The artifact includes a binary
patch, changed PNGs and a literal path manifest, allowing declared Figma PNGs
outside the content directory. The separate write job verifies its policy
helpers and patch, creates a commit without project hooks, and pushes only if
the branch still has the dispatched SHA. If another update moved it, dispatch
again from the new head. Default-branch runs only upload the patch and its apply
command; they never push. A successful feature-branch push also dispatches CI.
