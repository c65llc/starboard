---
title: "The command line for agents"
description: "Install the starboard command where your agent can find it, and learn the commands, JSON output and exit codes an agent uses to read, check and fix a Starboard reference."
---

# The command line for agents

Every way of using Starboard with an agent runs the same `starboard`
binary: the skills tell the agent which `starboard` commands to run, the
MCP server is `starboard mcp`, and the app's agent panel calls the same core.
This page covers getting the command onto your machine so an agent can run
it, and the commands that matter most to an agent.

## Install it where the agent can find it

Pick one of these. Each gives you the same command.

**The desktop app.** [Download it](https://starboard.uijig.com/#download)
and choose **Install Command Line Tools…** from the **Starboard** menu on
macOS or the **Help** menu on Windows and Linux. On macOS this links
`/usr/local/bin/starboard` to the copy inside the app, so each app update
updates the command too. On Windows it goes in `%LOCALAPPDATA%\uijig\bin`,
on Linux in `~/.local/bin`; both are added to your `PATH`. The
[desktop guide](../../guides/desktop/#command-line-tools) has the details.

**A release archive.** Download the archive for your system from the
[releases page](https://github.com/c65llc/starboard/releases), check it
against `checksums.txt`, and put `starboard` in a directory on your `PATH`.
[Install](../../getting-started/install/#from-a-release) walks through it.

**Go.** With Go 1.27 or later:

```text
go install github.com/c65llc/starboard/cmd/starboard@latest
```

Then check that it runs, in a new terminal:

<!-- verified: examples/travel-app mkdir .claude -->
```bash
starboard version
```

### Make sure the agent sees it

An agent finds `starboard` on the `PATH` it was started with, which is not
always your terminal's:

- **Terminal agents** (Claude Code, Codex, Gemini CLI, Aider) inherit the
  terminal's `PATH`. Open a new terminal after installing, then start the
  agent from it.
- **Editor agents** (Cursor, Copilot in VS Code) inherit the editor's
  environment. Quit and reopen the editor after installing. On macOS, an
  editor opened from the Dock reads `/etc/paths` and `~/.zprofile`, not
  `~/.zshrc`; `/usr/local/bin`, where the desktop app links the command, is
  always there.
- **The desktop app's own agent panel** runs a local agent through your
  login shell, so it finds what your terminal finds.

If the agent says it cannot find `starboard`, ask it to run
`starboard version` and to print its `PATH`, and compare that with your
terminal's.

Pin the version in CI the same way you would any tool. The
[GitHub Action](../../getting-started/ci/) takes a `version:`, and an agent
running in CI should use the same one.

## The commands an agent uses

Each command finds the project by looking for `starboard.yaml` in the
current directory and its parents, like git does. In a monorepo, pass the
project's directory with `--dir` before the command:
`starboard --dir app lint`.

### Check: `lint`, `fmt`, `generate`

These three keep the reference correct, and the skills tell the agent to run
them after every edit.

<!-- verified: examples/travel-app -->
```bash
starboard fmt --check
starboard generate --check
starboard lint
```

<!-- output -->
```text
0 errors, 0 warnings
```

`fmt --check` and `generate --check` print nothing and exit 0 when the files
are formatted and the generated pages are current; otherwise they name the
files and exit 1. Without `--check`, `fmt` rewrites the files and `generate`
rewrites `generated/`. `starboard lint --fix` does both and then lints.

### Read lint as JSON

People read the text form; agents should read JSON:

<!-- verified: examples/travel-app -->
```bash
starboard lint --json
```

<!-- output -->
```text
{
  "version": 1,
  "errors": [],
  "warnings": []
}
```

When something is wrong, each finding has the same fields:

```json
{
  "rule": "unknown-area",
  "severity": "error",
  "file": "docs/flows/screens.yaml",
  "path": "screens.account.sign-in.area",
  "line": 13,
  "message": "unknown area account; add it to areas in starboard.yaml",
  "docs": "https://starboard.uijig.com/rules/unknown-area/"
}
```

`rule` is a stable ID, so an agent should act on it, not on the wording of
`message`. `path` says where in the file the problem is, and `docs` links
the rule's page, which says how to fix it. Some findings also carry `fix`,
a safe change the agent can make.

### Exit codes

Every command exits with the same codes, so an agent can tell a problem
with your reference from a mistake in its own command:

| Code | Means |
| --- | --- |
| `0` | Clean. |
| `1` | Findings: lint errors, or `--check` found files to change. Fix them and run again. |
| `2` | A usage error, or no project here. The command line is wrong, not the reference. |

With `--strict`, `lint` also exits 1 on warnings. CI should run it that way.

### Learn the rules and the grammar

<!-- verified: examples/travel-app -->
```bash
starboard rules --json
starboard schema screens
starboard schema config
```

`rules --json` lists every rule with its kind (correctness or quality), its
default severity, a one-line summary and its docs link. `schema` prints the
JSON Schema of `screens.yaml` or `starboard.yaml`: when an agent is unsure
whether a key or a region kind exists, the schema is the answer, and the
skills tell it to look there when a `schema-invalid` finding is unclear.

### See a screen

<!-- verified: examples/travel-app -->
```bash
starboard render trip.day
starboard render --form-factor web-wide trip.day
```

`render` prints a screen's wireframe as SVG, so an agent that can read
images can look at what it built. `starboard export scene --screen trip.day`
prints the same screen as a JSON design scene, with positions and sizes,
for an agent that would rather read numbers.

After building a screen in code, `starboard capture <screen-id>`
screenshots the real thing through the project's `capture.command`, so the
agent can compare it with the design; the skills say when to do that.

### The agent commands

These are the commands this section is about. The next pages cover each:

<!-- verified: examples/travel-app mkdir .claude -->
```bash
starboard skills list
starboard skills install --dry-run
starboard skills hooks claude-code
starboard skills mcp claude-code
```

- `skills list` names the skills this release carries.
- `skills install` writes them for each agent; `--dry-run` shows what it
  would change. See [Install and use the skills](../skills/).
- `skills hooks` prints the configuration that runs `fmt` and `lint` after
  an agent's edits. It edits nothing.
- `skills mcp` prints the configuration that starts the MCP server for an
  agent. It edits nothing. See [Connect the MCP server](../mcp/).

`starboard --help` lists every command, and the
[CLI reference](../../reference/cli/) describes each flag. An agent can
also read [/llms.txt](https://starboard.uijig.com/llms.txt), which lists
every command and MCP tool on one page.
