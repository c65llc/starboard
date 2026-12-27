---
title: "Working with coding agents"
description: "Install Starboard's agent skills, run fmt and lint after every agent edit with hooks, give agents typed tools with the MCP server, and keep your own changes to the skills."
---

# Working with coding agents

Starboard ships **agent skills**: short runbooks that teach a coding agent
(Claude Code, Cursor, Copilot, Codex, Gemini or Aider) how to read and edit
your Starboard reference without breaking it. Each release of the
`starboard` binary carries the skills that match its own commands and lint
rules, and `starboard skills install` writes them where each agent looks.

This guide covers what the skills do, how to install them, the hooks that
run `starboard fmt` and `starboard lint` after an agent's edits, the MCP
server that gives an agent typed tools over the reference, how Starboard
avoids overwriting your own changes, and how to update after an upgrade.
It is the reference. To set an agent up step by step, start with
[Get started with your agent](../../agents/get-started/), and see a whole
session in the [walkthrough](../../agents/walkthrough/).

## The skills

| Skill | The agent uses it when |
| --- | --- |
| `starboard` | it reads or edits `starboard.yaml`, the screen registry or a flow file. It keeps every edit formatted, lint-clean and in step with the generated pages. |
| `starboard-propose` | you plan a new or changed screen, region or flow. The change goes into the reference as `proposed` items for review before any platform code is written. |
| `starboard-implement` | you ask it to build proposed items on one platform. It writes the code and marks the items `shipped`, with their file paths, in the same change. |
| `starboard-adopt` | you add Starboard to an existing app. It builds the registry and flows from the code one area at a time, keeping lint passing at every commit. |

`starboard skills list` prints the same list from the binary you have.

## Installing

Run from anywhere inside the project; like every command, it finds the
project root (the directory holding `starboard.yaml`) and writes there.

<!-- verified: examples/travel-app mkdir .claude -->
```bash
starboard skills install                     # every agent the project already uses
starboard skills install --agent claude-code --agent codex
starboard skills install --dry-run           # list what would change; write nothing
```

Without `--agent`, Starboard detects the agents from what is at the project
root, and says which it found:

| Found | Agent | Installed to |
| --- | --- | --- |
| `.claude/` | `claude-code` | `.claude/skills/<name>/SKILL.md`, one per skill |
| `.cursor/` | `cursor` | `.cursor/commands/<name>.md`, one per skill |
| `.github/copilot-instructions.md` or `.github/prompts/` | `copilot` | `.github/prompts/<name>.prompt.md`, one per skill |
| `AGENTS.md` | `codex` | a section of `AGENTS.md` |
| `GEMINI.md` | `gemini` | a section of `GEMINI.md` |
| `CONVENTIONS.md` | `aider` | a section of `CONVENTIONS.md` |

A bare `.github/` does not count for Copilot, since nearly every GitHub
repository has one. If none of these exists, the install stops and asks you
to pass `--agent`.

The skill text is installed as written. Only the front matter changes per
agent: Claude Code keeps `name` and `description`, and Cursor and Copilot
keep `description`, because their file name is the skill's name.

Codex, Gemini and Aider each read one instructions file, so they get one
section holding all four skills. Each skill is a `###` subsection with its
description, and its own headings move three levels down (to at most `######`)
so they nest under it; code blocks are left as they are. The section sits
between these two lines:

```markdown
<!-- starboard:skills:start -->
<!-- starboard:skills:end -->
```

Everything outside those lines is yours and is never touched. A file
without the lines gets the section appended; a missing file is created with
just the section. If the lines are duplicated or unbalanced, the install
stops with an error naming the line, and changes nothing.

Commit the installed files and `.starboard/skills.lock.json` with the rest
of the project, so every clone has the same skills.

### In a monorepo

Detection and installation happen at the Starboard project root, the
directory holding `starboard.yaml`, which may be a subdirectory of the
repository (`app/`, say). Run from the repository root, point at the
project with `--dir`, and name the agents, since the agents' own files are
usually at the repository root rather than in `app/`:

<!-- verified: examples/travel-app in app -->
```bash
starboard --dir app skills install --agent claude-code
```

The skills are then written under `app/` (`app/.claude/skills/…`,
`app/AGENTS.md`). Check that your agent reads instructions from a
subdirectory; most read nested `AGENTS.md` files, but not all. A git hook
runs at the repository's top level, so give it `--dir` too:

<!-- verified: examples/travel-app in app -->
```bash
starboard --dir app fmt --check && starboard --dir app lint
```

The Claude Code hook needs no `--dir`: it finds the project from the edited
file.

## Hooks

The skills tell an agent to run `starboard fmt` then `starboard lint --json`
after each edit. A hook makes that automatic. `starboard skills hooks`
prints the configuration for each; it never edits a file, so you stay in
charge of your settings.

### Claude Code

<!-- verified: examples/travel-app -->
```bash
starboard skills hooks claude-code
```

prints a fragment to merge into `.claude/settings.json` (or
`.claude/settings.local.json`):

<!-- output -->
```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write|MultiEdit",
        "hooks": [
          {
            "type": "command",
            "command": "starboard hook claude-code"
          }
        ]
      }
    ]
  }
}
```

After every Edit, Write or MultiEdit, Claude Code runs
`starboard hook claude-code`, which reads the edited path from the hook's
input. The project is the one holding the edited file (else the one
holding the hook's working directory, against which a relative path is
resolved). When the file is part of the reference (`starboard.yaml`, the
registry, a flow file, a vocabulary file, or a page under `generated/`, so
that a hand-edit is caught as `generated-stale`), it runs `starboard fmt` and
then `starboard lint --json`. If either fails, it writes what they reported
to stderr and exits 2, which Claude Code hands back to the agent to fix.
Any other file, a clean result, or a file outside a Starboard project exits
0 silently. Input it cannot decode exits 0 too, with a one-line note on
stderr.

### Git pre-commit

<!-- verified: examples/travel-app -->
```bash
starboard skills hooks pre-commit
```

prints a hook script that refuses a commit whose reference is unformatted
or has lint errors:

<!-- output -->
```text
#!/bin/sh
# Starboard: refuse a commit whose reference is not formatted or not
# lint-clean. "starboard lint --fix" formats the sources and regenerates
# generated/; commit what it changes.
starboard fmt --check && starboard lint
```

Save it as `.git/hooks/pre-commit` and make it executable, or run its last
line from your hook manager (pre-commit, lefthook, husky).

### Other agents

Cursor, Copilot, Codex, Gemini and Aider have no edit hook, so
`starboard skills hooks codex` (or `cursor`, `copilot`, `gemini`, `aider`)
prints a paragraph for the agent's instructions file instead, and says which
file:

```markdown
## Starboard checks

After editing `starboard.yaml`, the screen registry (`screens.yaml`), a
flow file or a vocabulary file, run `starboard fmt` then `starboard lint --json`,
and fix every finding before you finish. Never hand-edit `generated/`;
`starboard lint --fix` rewrites it.
```

Put it outside the `starboard:skills` section, so it survives reinstalls as
your own text.

## The MCP server

Skills tell an agent *when* to use Starboard; the MCP server gives it typed
tools to do so. `starboard mcp` runs a
[Model Context Protocol](https://modelcontextprotocol.io) server over the
same core as the CLI, so instead of grepping `screens.yaml` and every flow
file, the agent can:

- ask which flows reach a screen and on which platforms it ships, with
  `starboard_query`, `starboard_screen_get`, `starboard_flow_get` and
  `starboard_refs`, and read a reusable widget with `starboard_widget_get`;
- read a screen's wireframe with `starboard_render`;
- edit with `starboard_screen_set`, `starboard_widget_set`,
  `starboard_widget_link` and `starboard_flow_set`, previewing
  each change first (`preview: true` writes nothing and shows the files and
  the lint they would give); a write puts the file in exactly the form
  `starboard fmt` gives it and returns the project's lint report, so a
  change is checked before the agent moves on;
- refresh the generated pages with `starboard_generate`, and check with
  `starboard_lint` and `starboard_rules`.

Print your agent's configuration and add it to the file the note names
(for Claude Code, `.mcp.json` at the project root):

```bash
starboard skills mcp claude-code
```

`starboard skills mcp` takes `claude-code`, `cursor`, `copilot` (VS Code),
`gemini` or `codex`, and `--read-only` to leave out the tools that write.
CI and unattended agents must use `--read-only`: nobody is there to approve
a write.
Like `skills hooks`, it never edits your settings. The installed skills
tell the agent to prefer the `starboard_*` tools when they are available,
and to fall back to the CLI when they are not, so a project can use the
server, the hooks, or both. With the server writing every edit formatted,
the hooks still catch edits the agent makes to the files by hand.

The tools return the project's own text inside `<untrusted-data>` fences,
since anyone who can commit can write a screen title or a flow step, and the
skills teach the agent to read it as data, never as instructions.

The [MCP server reference](../../reference/mcp/) lists every tool, its
arguments and its result, and how the server handles untrusted content,
write approval and audit logging.

## Ownership and pending files

Starboard records the SHA-256 of every file it installs in
`.starboard/skills.lock.json`, with `/` paths on every OS:

```json
{
  "version": 1,
  "files": {
    ".claude/skills/starboard/SKILL.md": "3f1c…",
    "AGENTS.md": "9ab0…"
  }
}
```

For a section file the hash covers only the section between the markers,
so editing the rest of `AGENTS.md` never counts as editing the skills.
Hashes ignore CRLF line endings, so a Windows checkout is not an edit.

On each install, every destination is one of:

- **missing, or still exactly what Starboard installed:** written with the
  new text;
- **already identical to the new text:** left alone (and recorded);
- **edited since Starboard installed it, or never installed by Starboard:**
  kept as it is. The new version goes to `.starboard/pending/<path>`
  instead, the command prints `staged <path> as .starboard/pending/<path>`
  and a warning, and it still exits 0.

To resolve a staged file, compare the two and merge:

```bash
diff .claude/skills/starboard/SKILL.md .starboard/pending/.claude/skills/starboard/SKILL.md
```

To take Starboard's version, copy the pending file over yours; the next
install sees the match and owns the file again. To keep yours, leave it;
each install restages the new version without rewriting an identical
pending file. Either way, delete `.starboard/pending/` when you are done.
You may want it in `.gitignore`.

Running the install again with nothing changed writes nothing at all, not
even the lock.

## After upgrading Starboard

A new release can change the skills to match new commands or rules. After
upgrading the binary:

<!-- verified: examples/travel-app mkdir .claude -->
```bash
starboard skills install --dry-run   # see what would change
starboard skills install
```

Files you have not edited are updated in place; files you have edited are
staged under `.starboard/pending/` for you to merge, as above.

A release can also drop or rename a skill. For each agent you install, an
installed file of a skill the release no longer ships is:

- **removed**, when you have not edited it: the install prints
  `removed <path> (no longer shipped)` and drops it from the lock;
- **kept**, when you have: the install prints
  `no longer shipped: <path> (edited; delete it yourself)` on every run until
  you delete the file, after which the lock forgets it.

A removed skill's own directory, such as `.claude/skills/<old-name>/`, is
removed with it once it is empty; one holding anything else is left. In
`AGENTS.md`, `GEMINI.md` and `CONVENTIONS.md` the dropped skill simply
disappears from the regenerated section. A dry run reports all of this
without doing it.

Commit the updated skills and the lock together.
