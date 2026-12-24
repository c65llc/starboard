---
title: "Flow files"
description: "The format of a flow file - its sections, front matter, references, description, path and steps."
---

# Flow files

A flow is a Markdown file in `flows/` under the content root:
`docs/flows/flows/<id>.md`. [Flows](../../concepts/flows/) explains what
flows are for; this page is the format.

## Sections

A flow has four sections, with a `---` line between each and the next:

````markdown
---
id: export-a-note
title: Export a note
status: shipped
entry: library.main
---

**Goal:** get a note out of the app as a file.

---

```starboard-flow
@library.main
  #more -> @notes.export
```

---

1. Choose Export from @library.main#more.
2. Tap @notes.export#export.
````

They are the [front matter](#front-matter), the
[description](#the-description), the [path](#the-path) and the
[steps](#the-steps). The description and the steps may be empty; the path's
block is always there, even with nothing in it. A section out of place is
[flow-section-invalid](../../rules/flow-section-invalid/).

## Front matter

The file starts with YAML front matter between two `---` lines
([flow-frontmatter-invalid](../../rules/flow-frontmatter-invalid/)):

```yaml
---
id: export-a-note
title: Export a note
status: shipped
actors: [writer]
entry: library.main
platforms: [macos, windows]
---
```

| Key | Required | Value |
| --- | --- | --- |
| `id` | yes | Lowercase letters, digits and hyphens, starting with a letter. It must be the file's name without `.md` ([flow-id-mismatch](../../rules/flow-id-mismatch/)). |
| `title` | yes | The flow's name for people. |
| `status` | yes | `shipped` or `proposed`. A shipped flow may not refer to anything proposed on its platforms ([shipped-flow-proposed-ref](../../rules/shipped-flow-proposed-ref/)). |
| `actors` | no | Who does it, as a list: `[traveller]`, `[organizer, traveller]`. |
| `entry` | yes | The ID of the screen the flow starts on ([ref-unresolved](../../rules/ref-unresolved/)). A flow's entry screen counts as reachable for [unreachable-screen](../../rules/unreachable-screen/). |
| `platforms` | no | The platforms the flow applies to. Default: every configured platform. |

`starboard fmt` writes the keys in the order above and removes trailing
whitespace from the file. It lines up the arrows of the path and leaves
the words of the description and the steps as they are. Anchors and aliases are not allowed
([yaml-alias-not-allowed](../../rules/yaml-alias-not-allowed/)).

## References

Anywhere in the body, `@screen.id` refers to a screen and
`@screen.id#region` to a region of it: `@trip.timeline`,
`@trip.timeline#add-activity`. The screen must be registered, and the
region must be in one of its layouts
([ref-unresolved](../../rules/ref-unresolved/)). An `@` directly after a
letter, a digit, `_`, `@` or `.` does not start a reference, so e-mail
addresses are left alone.

A reference can end in `~state` to name one of the screen's
[states](../screens-yaml/#screen-states): `@cart.main~empty`,
`@cart.main#checkout~filled`. The state goes after the region. The screen
must declare it ([state-unknown](../../rules/state-unknown/)). The
walk-through draws a step whose reference names a state with the screen in
that state; a reference without one shows the screen's first state.

## The description

Markdown for readers. Starboard checks the references in it and reads
nothing else from it. By convention it opens with a `**Goal:**` paragraph
saying what the person wants, and ends with a `## Platform adaptations`
list when the flow differs on a platform:

```markdown
**Goal:** get a note out of the app as a file.

## Platform adaptations

- **web:** @notes.export is proposed; the web app cannot export yet.
```

## The path

A fenced `starboard-flow` block that says where the flow goes:

```text
@library.main
  #more -> @notes.export

@notes.export
  #export -> @library.main
  #export -> "No space left" when "the disk is full"

"No space left"
  -> @notes.export
```

- **A place** is an unindented line: a screen, `@screen.id` or
  `@screen.id~state`, or a **moment**, a quoted phrase for something that is
  not a screen, such as an error or something the system does.
- **A move** is an indented line under the place it leaves:
  `#region -> place when "condition"`. The region is one of that screen's,
  written without the screen. Leave it out when no one region leads on, and
  leave `when` out when the move always happens. A moment has no regions.
- A place with no moves of its own needs no line; pointing at it is enough.
- `//` starts a comment, on its own line or after a place or a move.
  `starboard fmt` keeps comments.
- In a quoted phrase, write `\"` for a quotation mark and `\\` for a
  backslash.

The flow starts at its `entry`, so the path does not repeat that. It says
nothing about where things are drawn: the web app arranges the picture, and
dragging screens and arrows there writes these lines. References in the
path are checked like any other.
[flow-ref-not-in-diagram](../../rules/flow-ref-not-in-diagram/) warns when
the description or the steps refer to a screen the path does not visit.

## The steps

A numbered list, and nothing else. Each item is one step, numbered in order
whatever number the Markdown gives it. The step's first reference is the
screen it happens on, and the first region it names on that screen is where
to act: "On `@plants.list`, choose `@plants.list#due-plant`" acts on
`due-plant`. The web app's walk-through shows both;
[step-without-ref](../../rules/step-without-ref/) warns about a step
without one. A step's nested bullets are its branches: what happens
otherwise.

```markdown
1. Select the note in @library.main#notes.
2. Choose Export from @library.main#more.
3. Choose a format in @notes.export#format and a place in
   @notes.export#location.
4. Tap @notes.export#export.
   - With no space left, an error says so and nothing is written.
```

## Older flows

Before flows had sections, the path was a fenced `mermaid` flowchart and
the steps were the first numbered list under a heading named `Steps`.
Starboard still reads and checks such a flow, and
[flow-format-old](../../rules/flow-format-old/) warns about it. Run
[`starboard migrate flows`](../cli/#starboard-migrate-flows) to rewrite
every one as sections.
