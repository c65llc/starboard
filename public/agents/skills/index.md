---
title: "Install and use the skills"
description: "Install Starboard's four agent skills for Claude Code, Codex, Cursor, Copilot, Gemini or Aider, run fmt and lint after every agent edit, and use each skill with prompts that work."
---

# Install and use the skills

A skill is a short runbook that teaches a coding agent one job: which files
to read, what to change, which commands to run afterwards and how to fix
what they report. Starboard ships four, and each release of the `starboard`
binary carries the versions that match its own commands and rules. This
tutorial installs them, adds the check that runs after every edit, and then
uses each skill.

It assumes `starboard` is installed ([the command line for agents](../command-line/))
and that you are in a project with a `starboard.yaml`. To follow along in an
empty folder, create Claude Code's `.claude/` folder (so `skills install`
detects Claude Code) and a project first:

```bash
mkdir .claude
```

<!-- verified: empty mkdir .claude -->
```bash
starboard init --platform web
```

## The four skills

<!-- verified: empty mkdir .claude -->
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

The line after each name is what the agent reads to decide when to use it,
so you rarely have to name a skill: ask for the change, and the agent picks
the skill that fits. You can still name one ("use starboard-propose") when
you want to be sure.

## Install them

Run `skills install` at the project root (or anywhere inside the project):

<!-- verified: empty mkdir .claude -->
```bash
starboard skills install
```

<!-- output -->
```text
agents: claude-code (detected)
wrote .claude/skills/starboard-adopt/SKILL.md
wrote .claude/skills/starboard-implement/SKILL.md
wrote .claude/skills/starboard-propose/SKILL.md
wrote .claude/skills/starboard/SKILL.md
4 written, 0 unchanged, 0 staged
```

Starboard decided which agents to install for from what is at the project
root. This folder has a `.claude/` directory, so it installed for Claude
Code. Each agent looks for its instructions in a different place:

| Agent | Detected from | The skills go to |
| --- | --- | --- |
| Claude Code (`claude-code`) | `.claude/` | `.claude/skills/<name>/SKILL.md`, one per skill |
| Cursor (`cursor`) | `.cursor/` | `.cursor/commands/<name>.md`, one per skill |
| GitHub Copilot (`copilot`) | `.github/copilot-instructions.md` or `.github/prompts/` | `.github/prompts/<name>.prompt.md`, one per skill |
| Codex (`codex`) | `AGENTS.md` | one section of `AGENTS.md` |
| Gemini CLI (`gemini`) | `GEMINI.md` | one section of `GEMINI.md` |
| Aider (`aider`) | `CONVENTIONS.md` | one section of `CONVENTIONS.md` |

When the project has none of these yet, or you want an agent it did not
detect, name it. You can name several:

<!-- verified: empty mkdir .claude -->
```bash
starboard skills install --agent codex --agent cursor
```

<!-- output -->
```text
wrote .cursor/commands/starboard-adopt.md
wrote .cursor/commands/starboard-implement.md
wrote .cursor/commands/starboard-propose.md
wrote .cursor/commands/starboard.md
wrote AGENTS.md
5 written, 0 unchanged, 0 staged
```

Codex, Gemini and Aider read one instructions file, so they get one section
of it, between `<!-- starboard:skills:start -->` and
`<!-- starboard:skills:end -->`. Everything outside those two lines is yours:
Starboard never touches it, and a file that did not exist is created with
just the section.

Commit what was written, with `.starboard/skills.lock.json`, which records
what Starboard installed. Everyone who clones the repository then has the
same skills, whichever agent they use.

### Agent by agent

- **Claude Code** loads a skill when its description matches what you ask.
  Type `/` in Claude Code to see them listed; `/starboard-propose` runs one
  directly.
- **Cursor** shows each skill as a command: type `/` in the chat and pick
  `starboard-propose`, or just ask and let the agent follow the rule.
- **Copilot** in VS Code agent mode lists each skill as a prompt file: type
  `/` in the chat, or attach it with **Add Context**.
- **Codex**, **Gemini CLI** and **Aider** read their instructions file at the
  start of every session, so the skills are always in context.

## Check every edit with a hook

Every skill tells the agent to run `starboard fmt` and then
`starboard lint --json` after an edit, and to keep going until lint is
clean. A hook makes sure of it. `skills hooks` prints the configuration; it
never edits your settings.

### Claude Code

<!-- verified: empty mkdir .claude -->
```bash
starboard skills hooks claude-code
```

Merge what it prints into `.claude/settings.json`. It runs
`starboard hook claude-code` after every Edit, Write or MultiEdit. When the
edited file is part of the reference, the hook formats the project and
lints it; if lint fails, Claude Code gets the findings and fixes them before
it moves on. Other files, and a clean result, pass silently.

### Any agent: a git pre-commit hook

<!-- verified: empty mkdir .claude -->
```bash
starboard skills hooks pre-commit
```

<!-- output -->
```text
#!/bin/sh
# Starboard: refuse a commit whose reference is not formatted or not
# lint-clean. "starboard lint --fix" formats the sources and regenerates
# generated/; commit what it changes.
starboard fmt --check && starboard lint
```

Save it as `.git/hooks/pre-commit` and make it executable, or put its last
line in your hook manager (pre-commit, lefthook, husky). An agent that
commits then cannot commit a broken reference.

### Cursor, Copilot, Codex, Gemini and Aider

These agents have no edit hook, so `skills hooks` gives them a paragraph
for their instructions instead, and says where it goes:

<!-- verified: empty mkdir .claude -->
```bash
starboard skills hooks codex
```

Put it outside the `starboard:skills` section, so a later install leaves it
alone.

## Use each skill

These prompts are examples, not magic words: say what you want in your own
words. What matters is that the agent can tell which job it is doing.

### starboard: questions and small edits

Use it for anything that reads or changes the reference directly. The
prompts below fit the [travel-app example](../../examples/travel-app/); use
your own screens' names.

> Which flows go through the trip timeline, and which platforms ship it?

> Rename the region `join` on `home.trips` to `join-with-code`, and fix
> every reference to it.

The agent reads `screens.yaml` and the flows (or asks the MCP server), makes
the change, then runs `starboard fmt` and `starboard lint --json` and fixes
what lint reports. A rename shows why this matters: an ID that changes in
one place and not another is a `ref-unresolved` error, and lint names every
place the agent missed.

### starboard-propose: plan before code

Use it when you want a change designed and reviewed before anyone builds it.

> Propose a budget screen for a trip, reached from the trip's info screen,
> with a list of expenses, a running total and an add button. Write the
> flow too.

The agent adds the screen with `status: proposed`, adds `to:` on the region
that leads to it, writes or updates the flow, regenerates the pages and
lints. It ends with a summary for review: the screens and regions it added,
what a person now does step by step, the wireframes to look at under
`generated/wireframes/`, and the questions you need to decide. Open the
wireframes (or run `starboard render <screen-id>`) and reply with changes
until the proposal is right; then commit it or open a pull request.

### starboard-implement: build it on one platform

Use it once a proposal is agreed. Always name the platform; the skill asks
if you do not.

> Implement the packing list (`trip.packing`) on web.

The agent builds each proposed screen and region in that platform's code,
lists the files under `files.web`, and changes the status for web to
`shipped` in the same change, leaving the other platforms `proposed`. Lint
then checks that the files exist (`file-missing`) and that no new screen
file is left unregistered (`unregistered-screen-file`). When the project has
a `capture.command`, the agent screenshots the built screen with
`starboard capture` and compares it with the design.

### starboard-adopt: start from an existing app

Use it once, to bring an app that has no reference into Starboard.

> Add Starboard to this app. The iOS code is under `ios/`, the Android code
> under `android/`. Start with the onboarding area.

The agent runs `starboard init`, sets each platform's source roots and
screen file patterns, and then works area by area: it registers every
screen file in the area (or lists it under `unmapped` with a reason),
describes each screen's layout from its code, and commits the area only
when `starboard lint` passes. Ask it to stop after each area so you can
review; a large app is many small commits, never one big one.

## Keep the skills up to date

A new Starboard release can change the skills to match new commands and
rules. After upgrading `starboard`, run:

<!-- verified: empty mkdir .claude -->
```bash
starboard skills install --dry-run
starboard skills install
```

Files you have not edited are updated in place. A file you have edited is
kept as it is, and the new version is written to `.starboard/pending/`
instead, with a warning naming it. Compare the two, merge what you want,
and delete `.starboard/pending/`. A skill a release no longer ships is
removed, unless you edited it.

[Working with coding agents](../../guides/agents/) is the full reference for
installing, the lock file, monorepos and upgrades.

## Next

[Connect the MCP server](../mcp/) gives the agent typed tools, so it reads
one screen instead of the whole registry and previews each edit before it
writes.
